# EasyFingerBrowser 实现计划

## 技术选型

| 层 | 选择 | 理由 |
|---|------|------|
| 构建 | electron-vite (>=2.0) | 官方 Electron + Vite 集成，HMR、别名、预构建开箱即用 |
| 渲染框架 | React 18 + TypeScript | 成熟组件生态 |
| 样式 | TailwindCSS (PostCSS) | 快速构建管理界面，零运行时 |
| 状态管理 | Zustand | 轻量无 boilerplate，与 React 脱钩 |
| 数据库 | better-sqlite3 | 嵌入式 SQLite，同步 API，零配置 |
| 通信 | contextBridge + ipcRenderer/ipcMain | 安全隔离，白名单通道 |
| 代理 | mihomo (Clash.Meta) 子进程 + REST API | 支持全协议，API 可控 |
| UUID | uuid (v4) | Profile ID 生成 |
| 打包 | electron-builder | NSIS / portable / MSI |

---

## 架构分层

```
┌──────────────────────────────────────────────────────────┐
│                    Renderer Process (React)               │
│  Routes: /(列表) /new(新建) /edit/:id(编辑)               │
│  Components: ProfileList ProfileForm ProxyConfigPanel    │
│  Store: profileStore (Zustand)                            │
│                    ↕ contextBridge                         │
├──────────────────────────────────────────────────────────┤
│                    Main Process (Node.js)                  │
│  index.ts / database.ts / profile-repo.ts                 │
│  ipc-handlers.ts / windows.ts / templates.ts              │
│  mihomo-manager.ts / proxy-router.ts                      │
│                    ↕ child_process / REST API              │
├──────────────────────────────────────────────────────────┤
│                    Resources                               │
│  userData/profiles.db (SQLite)                             │
│  userData/mihomo/ (config.yaml + mihomo binary)            │
├──────────────────────────────────────────────────────────┤
│                    BrowserWindow 实例池                     │
│  Profile A                  Profile B                     │
│  ├ session: partition-{id}  ├ session: partition-{id}    │
│  ├ preload: 指纹注入        ├ preload: 指纹注入          │
│  └ proxy: socks5://:17891    └ proxy: socks5://:17892    │
└──────────────────────────────────────────────────────────┘
```

## 数据模型

### TypeScript (`src/shared/types.ts`)

```typescript
export interface FingerprintConfig {
  os: 'windows' | 'macos' | 'linux'
  userAgent: string
  screenWidth: number; screenHeight: number; screenDepth: number
  timezone: string          // IANA 时区名 'America/New_York'
  locale: string            // 'en-US'
  languages: string[]
  webglVendor: string; webglRenderer: string
  fonts: string[]
  deviceMemory: number      // 2|4|8|16
  hardwareConcurrency: number // 2|4|8|16
  canvasNoise: boolean; canvasNoiseLevel: number
  audioNoise: boolean; audioNoiseLevel: number
  webRTCEnabled: boolean
  doNotTrack: boolean
  clientRectsNoise: boolean
}

export interface ProxyConfig {
  type: 'direct'|'http'|'socks5'
  host: string; port: number; username?: string; password?: string
  useMihomo: boolean; mihomoNodeName?: string; mihomoSocksPort?: number
}

export interface Profile {
  id: string; name: string; group: string
  proxy: ProxyConfig; fingerprint: FingerprintConfig
  status: 'idle'|'running'|'error'
  lastActiveWindowBounds?: { x:number; y:number; width:number; height:number }
  createdAt: number; updatedAt: number; lastUsedAt: number|null
}
```

### SQLite Schema

```sql
CREATE TABLE IF NOT EXISTS profiles (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL DEFAULT '',
  group_name    TEXT NOT NULL DEFAULT '默认',
  -- proxy
  proxy_type    TEXT NOT NULL DEFAULT 'direct' CHECK(proxy_type IN ('direct','http','socks5')),
  proxy_host    TEXT NOT NULL DEFAULT '',         proxy_port    INTEGER NOT NULL DEFAULT 0,
  proxy_username TEXT NOT NULL DEFAULT '',        proxy_password TEXT NOT NULL DEFAULT '',
  proxy_use_mihomo INTEGER NOT NULL DEFAULT 0,   proxy_mihomo_node TEXT NOT NULL DEFAULT '',
  -- fingerprint
  fp_os            TEXT NOT NULL DEFAULT 'windows',
  fp_user_agent    TEXT NOT NULL DEFAULT '',
  fp_screen_w      INTEGER NOT NULL DEFAULT 1920, fp_screen_h INTEGER NOT NULL DEFAULT 1080,
  fp_screen_depth  INTEGER NOT NULL DEFAULT 24,
  fp_timezone      TEXT NOT NULL DEFAULT 'UTC',   fp_locale TEXT NOT NULL DEFAULT 'en-US',
  fp_languages     TEXT NOT NULL DEFAULT '["en-US","en"]',
  fp_webgl_vendor  TEXT NOT NULL DEFAULT '',      fp_webgl_renderer TEXT NOT NULL DEFAULT '',
  fp_fonts         TEXT NOT NULL DEFAULT '[]',
  fp_device_memory INTEGER NOT NULL DEFAULT 8,     fp_hardware_conc INTEGER NOT NULL DEFAULT 8,
  fp_canvas_noise      INTEGER NOT NULL DEFAULT 1, fp_canvas_noise_level REAL NOT NULL DEFAULT 0.05,
  fp_audio_noise       INTEGER NOT NULL DEFAULT 1, fp_audio_noise_level REAL NOT NULL DEFAULT 0.0001,
  fp_webrtc_enabled    INTEGER NOT NULL DEFAULT 0,
  fp_do_not_track      INTEGER NOT NULL DEFAULT 0, fp_client_rects_noise INTEGER NOT NULL DEFAULT 0,
  -- meta
  status       TEXT NOT NULL DEFAULT 'idle',
  last_bounds  TEXT,  -- JSON {x,y,w,h}
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_used_at INTEGER
);
```

### IPC 通道设计

| 通道 | 参数 | 返回 | 方向 |
|------|------|------|------|
| `profile:list` | group? | Profile[] | req/res |
| `profile:get` | id | Profile\|null | req/res |
| `profile:create` | CreateProfileInput | Profile | req/res |
| `profile:update` | id, Partial\<Profile\> | Profile | req/res |
| `profile:delete` | id | void | req/res |
| `profile:duplicate` | id | Profile | req/res |
| `window:open` | profileId | void | req/res |
| `window:close` | profileId | void | req/res |
| `window:list` | — | RunningWindow[] | req/res |
| `window:closeAll` | — | void | req/res |
| `template:list` | — | FingerprintTemplate[] | req/res |
| `mihomo:status` | — | MihomoStatus | req/res |
| `mihomo:start/stop/restart` | — | void | req/res |
| `mihomo:testDelay` | nodeName | number | req/res |
| `window:stateChanged` | {profileId,status} | — | push (main→renderer) |
| `mihomo:statusChanged` | MihomoStatus | — | push (main→renderer) |

---

## Phase 1 — 项目骨架（~20 文件）

### 1.1 package.json 核心依赖

```
dependencies: electron ^33, electron-vite ^2.3, react ^18, react-dom ^18,
  zustand ^5, better-sqlite3 ^11, uuid, @electron-toolkit/preload
devDependencies: @types/react, @types/react-dom, @types/better-sqlite3,
  @types/uuid, typescript ^5.6, tailwindcss, postcss, autoprefixer,
  electron-builder
scripts: dev=electron-vite dev, build=electron-vite build, pack=electron-vite build && electron-builder --win
```

### 1.2 构建配置

**electron.vite.config.ts**: main→src/main/index.ts, preload→src/preload/index.ts, renderer→src/renderer/index.html, 别名@/→src/, external:['better-sqlite3']

**tailwind.config.ts** (renderer 目录): content=['./src/renderer/**/*.{tsx,ts,html}']

**tsconfig.json**: strict:true, paths: {"@/*": ["./src/*"]}

### 1.3 src/main/index.ts

```typescript
app.whenReady().then(() => {
  const db = initDatabase(app.getPath('userData'))
  const wm = new WindowManager(db, (ch, data) => mainWindow?.webContents.send(ch, data))
  registerIpcHandlers(db, wm)
  mainWindow = createMainWindow()
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => closeDatabase(db))
```

### 1.4 src/main/database.ts

```typescript
export function initDatabase(userDataPath: string): Database {
  const db = new Database(path.join(userDataPath, 'profiles.db'))
  db.pragma('journal_mode = WAL')
  db.exec(CREATE_TABLE_SQL)
  return db
}
export function closeDatabase(db: Database) { db.close() }
```

### 1.5 src/main/profile-repo.ts

```typescript
class ProfileRepo {
  constructor(private db: Database) {}

  list(group?: string): Profile[] {
    const sql = group
      ? 'SELECT * FROM profiles WHERE group_name=? ORDER BY updated_at DESC'
      : 'SELECT * FROM profiles ORDER BY updated_at DESC'
    return this.db.prepare(sql).all(group).map(toProfile)
  }

  getById(id: string): Profile | undefined {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id=?').get(id)
    return row ? toProfile(row) : undefined
  }

  create(input: CreateProfileInput): Profile {
    const id = uuidv4(), now = Date.now()
    this.db.prepare(`INSERT INTO profiles (id, name, group_name, ...created_at,updated_at)
      VALUES (?,?,?,...,?,?)`).run(id, input.name, input.group||'默认', ...serialize(input), now, now)
    return this.getById(id)!
  }

  update(id: string, data: Partial<Profile>): Profile {
    const sets: string[] = [], vals: any[] = []
    for (const [key, val] of Object.entries(data)) {
      if (val === undefined || key === 'id') continue
      sets.push(`${snakeCase(key)}=?`)
      vals.push(serializeField(key, val))
    }
    if (sets.length === 0) return this.getById(id)!
    vals.push(Date.now(), id)
    this.db.prepare(`UPDATE profiles SET ${sets.join(',')},updated_at=? WHERE id=?`).run(...vals)
    return this.getById(id)!
  }

  delete(id: string) { this.db.prepare('DELETE FROM profiles WHERE id=?').run(id) }

  duplicate(id: string): Profile {
    const orig = this.getById(id)
    if (!orig) throw new Error('Profile not found')
    return this.create({ ...orig, name: orig.name + ' 副本', group: orig.group })
  }
}

function toProfile(row: any): Profile {
  return {
    id: row.id, name: row.name, group: row.group_name,
    proxy: {
      type: row.proxy_type, host: row.proxy_host, port: row.proxy_port,
      username: row.proxy_username || undefined, password: row.proxy_password || undefined,
      useMihomo: !!row.proxy_use_mihomo, mihomoNodeName: row.proxy_mihomo_node || undefined,
    },
    fingerprint: {
      os: row.fp_os, userAgent: row.fp_user_agent,
      screenWidth: row.fp_screen_w, screenHeight: row.fp_screen_h, screenDepth: row.fp_screen_depth,
      timezone: row.fp_timezone, locale: row.fp_locale,
      languages: JSON.parse(row.fp_languages || '["en-US"]'),
      webglVendor: row.fp_webgl_vendor, webglRenderer: row.fp_webgl_renderer,
      fonts: JSON.parse(row.fp_fonts || '[]'),
      deviceMemory: row.fp_device_memory, hardwareConcurrency: row.fp_hardware_conc,
      canvasNoise: !!row.fp_canvas_noise, canvasNoiseLevel: row.fp_canvas_noise_level,
      audioNoise: !!row.fp_audio_noise, audioNoiseLevel: row.fp_audio_noise_level,
      webRTCEnabled: !!row.fp_webrtc_enabled, doNotTrack: !!row.fp_do_not_track,
      clientRectsNoise: !!row.fp_client_rects_noise,
    },
    status: row.status,
    lastActiveWindowBounds: row.last_bounds ? JSON.parse(row.last_bounds) : undefined,
    createdAt: row.created_at, updatedAt: row.updated_at, lastUsedAt: row.last_used_at,
  }
}
```

### 1.6 src/main/ipc-handlers.ts

```typescript
export function registerIpcHandlers(repo: ProfileRepo, wm: WindowManager) {
  const wrap = <T>(fn: () => T) => {
    try { return { success: true, data: fn() } }
    catch (e) { return { success: false, error: String(e) } }
  }
  const handles: [string, Function][] = [
    ['profile:list', (g?) => wrap(() => repo.list(g))],
    ['profile:get', (id) => wrap(() => repo.getById(id))],
    ['profile:create', (d) => wrap(() => repo.create(d))],
    ['profile:update', (id, d) => wrap(() => repo.update(id, d))],
    ['profile:delete', (id) => wrap(() => { repo.delete(id); wm.close(id) })],
    ['profile:duplicate', (id) => wrap(() => repo.duplicate(id))],
    ['window:open', (id) => wrap(() => wm.open(id))],
    ['window:close', (id) => wrap(() => wm.close(id))],
    ['window:list', () => wrap(() => wm.getRunning())],
    ['template:list', () => wrap(() => getBuiltinTemplates())],
  ]
  for (const [ch, fn] of handles) ipcMain.handle(ch, fn as any)
}
```

### 1.7 src/main/windows.ts

```typescript
class WindowManager {
  private map = new Map<string, BrowserWindow>()
  constructor(
    private repo: ProfileRepo,
    private notify: (ch: string, data: any) => void,
  ) {}

  async open(profileId: string) {
    const existing = this.map.get(profileId)
    if (existing && !existing.isDestroyed()) { existing.focus(); return }
    const profile = this.repo.getById(profileId)
    if (!profile) throw new Error('Profile not found: ' + profileId)

    const ses = session.fromPartition(`persist:profile-${profileId}`)
    if (profile.proxy.type !== 'direct') await this.applyProxy(ses, profile)

    const win = new BrowserWindow({
      width: profile.fingerprint.screenWidth,
      height: profile.fingerprint.screenHeight,
      webPreferences: {
        session: ses,
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    win.loadURL('about:blank')
    win.webContents.on('did-finish-load', () => {
      win.webContents.postMessage('fingerprint-config', profile.fingerprint)
    })
    win.on('close', () => {
      this.repo.update(profileId, {
        lastActiveWindowBounds: win.getBounds(),
        status: 'idle', lastUsedAt: Date.now(),
      })
      this.map.delete(profileId)
      this.notify('window:stateChanged', { profileId, status: 'closed' })
    })
    this.map.set(profileId, win)
    this.repo.update(profileId, { status: 'running', lastUsedAt: Date.now() })
    this.notify('window:stateChanged', { profileId, status: 'running' })
  }

  private async applyProxy(ses: Session, p: Profile) {
    const { host, port, type, username, password } = p.proxy
    let rules = ''
    if (type === 'http')
      rules = username ? `http=${username}:${password}@${host}:${port}` : `http=${host}:${port}`
    else if (type === 'socks5')
      rules = username ? `socks5=${username}:${password}@${host}:${port}` : `socks5=${host}:${port}`
    if (rules) await ses.setProxy({ proxyRules: rules, proxyBypassRules: '<local>' })
  }

  close(id: string) {
    this.map.get(id)?.close()
    this.repo.update(id, { status: 'idle' })
  }
  closeAll() { for (const id of this.map.keys()) this.close(id) }
  getRunning() {
    return Array.from(this.map.entries())
      .filter(([,w]) => !w.isDestroyed())
      .map(([id, w]) => ({ profileId: id, bounds: w.getBounds() }))
  }
}
```

### 1.8 src/main/templates.ts

```typescript
// 5 个预置模板，每模板含完整 FingerprintConfig
// 模板1: Windows 11 Chrome 130 — 1920x1080, America/New_York, en-US
// 模板2: Windows 10 Chrome 120 — 1366x768, Asia/Shanghai, zh-CN
// 模板3: macOS Ventura Safari 17 — 1512x982, Europe/London, en-GB
// 模板4: macOS Sonoma Chrome 130 — 1920x1080, America/New_York, en-US
// 模板5: Linux Ubuntu Chrome 130 — 1920x1080, UTC, en-US
export function getBuiltinTemplates(): FingerprintTemplate[]
export function getTemplateById(id: string): FingerprintConfig | undefined
```

### 1.9 src/preload/index.ts

```typescript
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  profileAPI: {
    list: (group?: string) => ipcRenderer.invoke('profile:list', group),
    get: (id: string) => ipcRenderer.invoke('profile:get', id),
    create: (data: any) => ipcRenderer.invoke('profile:create', data),
    update: (id: string, data: any) => ipcRenderer.invoke('profile:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('profile:delete', id),
    duplicate: (id: string) => ipcRenderer.invoke('profile:duplicate', id),
  },
  windowAPI: {
    open: (id: string) => ipcRenderer.invoke('window:open', id),
    close: (id: string) => ipcRenderer.invoke('window:close', id),
    list: () => ipcRenderer.invoke('window:list'),
    closeAll: () => ipcRenderer.invoke('window:closeAll'),
  },
  templateAPI: { list: () => ipcRenderer.invoke('template:list') },
  onWindowStateChanged: (cb: Function) => {
    const h = (_: any, d: any) => cb(d)
    ipcRenderer.on('window:stateChanged', h)
    return () => ipcRenderer.removeListener('window:stateChanged', h)
  },
})

window.addEventListener('message', (event) => {
  if (event.data?.type === 'fingerprint-config')
    (window as any).__FINGERPRINT_CONFIG__ = event.data.config
})
```

### 1.10 src/preload/index.d.ts

```typescript
interface ElectronAPI {
  profileAPI: { list, get, create, update, delete, duplicate }
  windowAPI: { open, close, list, closeAll }
  templateAPI: { list }
  onWindowStateChanged: (cb: Function) => () => void
}
declare global { interface Window { electronAPI: ElectronAPI; __FINGERPRINT_CONFIG__?: any } }
```

### 1.11 src/renderer/src/main.tsx

```tsx
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>
)
```

### 1.12 src/renderer/src/App.tsx

```
<HashRouter>
  <Layout>  <!-- 左侧栏(品牌+统计) + 主内容区 -->
    <Routes>
      <Route path="/" element={<ProfileListPage />} />
      <Route path="/new" element={<ProfileFormPage />} />
      <Route path="/edit/:id" element={<ProfileFormPage />} />
    </Routes>
  </Layout>
</HashRouter>
```

### 1.13 src/renderer/src/store/profileStore.ts

```typescript
// Zustand store
interface ProfileStore {
  profiles: Profile[]
  runningWindows: Map<string, RunningWindow>
  loading: boolean; error: string | null
  selectedGroup: string | null; searchQuery: string

  fetchProfiles: (group?: string) => Promise<void>
  createProfile: (data: CreateProfileInput) => Promise<void>
  updateProfile: (id: string, data: Partial<Profile>) => Promise<void>
  deleteProfile: (id: string) => Promise<void>
  duplicateProfile: (id: string) => Promise<void>
  openWindow: (id: string) => Promise<void>
  closeWindow: (id: string) => Promise<void>
  setSearchQuery: (q: string) => void
  setSelectedGroup: (g: string | null) => void
}
// 组件挂载时通过 onWindowStateChanged 订阅窗口状态变化
```

### 1.14 src/renderer/src/components/ProfileListPage.tsx

```
布局: 操作栏(搜索+新建) → 分组 tab → 卡片网格
状态: loading→骨架屏 | empty→空状态引导 | error→错误+重试 | data→网格
卡片: name / 概要信息(国家+OS) / status灯 / 上次使用 / [打开/编辑/复制/删除]
```

### 1.15 src/renderer/src/components/ProfileFormPage.tsx

```
Tab 分三步:

Tab1 基本信息:
  name: TextInput(必填), group: Select(预设+自定义)

Tab2 指纹配置:
  OS选择 → 自动填充模板
  模板快速选择 | UA编辑 | 屏幕尺寸预置+自定义
  时区搜索选择 | 语言多选 | WebGL vendor/renderer
  内存/CPU核心 Select | Canvas/Audio/WebRTC/DNT 开关
  噪声强度滑块

Tab3 代理配置:
  Radio: 无代理/HTTP/SOCKS5/mihomo(Phase3)
  Host/Port/用户名/密码

底部: [取消] [保存]
```

### 1.16 src/renderer/src/styles/index.css

```
@tailwind base; @tailwind components; @tailwind utilities;
// 自定义滚动条样式、反选文本色等
```

### 1.17 src/shared/types.ts

```typescript
// 所有接口定义: Profile, FingerprintConfig, ProxyConfig, CreateProfileInput
// RunningWindow, FingerprintTemplate, MihomoStatus 等
```

---

## Phase 2 — 指纹注入系统（8 文件）

### 核心流程

```
创建 BrowserWindow → did-finish-load → webContents.postMessage('fingerprint-config', config)
                                    ↓
    preload/index.ts 接收 message → (window as any).__FINGERPRINT_CONFIG__ = config
                                    ↓
    DOMContentLoaded → applyAllPatches(config) → 各 patch 函数依次执行
                                    ↓
    页面 JS 执行时所有 API 已经被篡改
```

### 文件清单

```
src/preload/
├── index.ts          # 增强版: 接收配置并调用 applyAllPatches
├── patches/
│   ├── prng.ts       # 确定性伪随机数生成器
│   ├── navigator.ts  # webdriver / platform / languages / hardwareConcurrency 等
│   ├── screen.ts     # width / height / colorDepth / pixelDepth
│   ├── canvas.ts     # toDataURL + getImageData + measureText 加确定性噪声
│   ├── webgl.ts      # getParameter(37445/37446) 替换 vendor/renderer + getExtension 拦截
│   ├── audio.ts      # AudioBuffer.getChannelData 加噪声
│   ├── timezone.ts   # Intl.DateTimeFormat + Date.getTimezoneOffset
│   ├── fonts.ts      # canvas measureText 字体回退处理
│   └── webrtc.ts     # RTCPeerConnection 拦截/ICE candidate 过滤
```

### 各 patch 关键逻辑

**navigator.ts**: `Object.defineProperty` 覆写 webdriver→false, platform, languages, language, hardwareConcurrency, deviceMemory, doNotTrack, maxTouchPoints, plugins, userAgent, appVersion

**screen.ts**: `Object.defineProperties` 覆写 screen.width/height/availWidth/availHeight/colorDepth/pixelDepth

**canvas.ts**: 拦截 `CanvasRenderingContext2D.prototype.getImageData`，每像素 R/B 通道加 ±1 确定性噪声。拦截 `toDataURL` 同。噪声基于 profile 配置 hash 做种子，同一配置每次打开相同噪声模式。

**webgl.ts**: `getParameter` 对 37445/37446 返回配置值，`getExtension('WEBGL_debug_renderer_info')` 返回 null

**audio.ts**: `AudioBuffer.prototype.getChannelData` 在末尾 100 个采样点加细微信号偏移

**timezone.ts**: `Intl.DateTimeFormat.prototype.resolvedOptions` 返回配置时区；`Date.prototype.getTimezoneOffset` 根据 IANA 时区动态计算偏移（支持 DST）

**webrtc.ts**: 通过 `--disable-webrtc` 启动参数或 in-process 拦截 RTCPeerConnection 防止真实 IP 泄露

**prng.ts**: 线性同余法确定性 PRNG，`hashCode(JSON.stringify(config))` 做种子

---

## Phase 3 — 代理系统（4 文件）

### 方案选择

**单实例多入站端口**（推荐）: 一个 mihomo 进程，通过 listeners 配置多个 SOCKS5 端口，每端口对应不同 proxy-group（select 策略），每个 Profile 绑定一个端口

### 文件清单

```
src/main/
├── mihomo-manager.ts     # mihomo 子进程生命周期 + REST API 客户端
├── proxy-router.ts       # Profile → SOCKS5 端口映射

src/renderer/src/components/
├── ProxyConfigPanel.tsx  # Profile 编辑中的代理配置面板
└── MihomoDashboard.tsx   # mihomo 全局控制面板
```

### mihomo-manager.ts

```typescript
class MihomoManager {
  // 字段: process, configDir, apiUrl (http://127.0.0.1:9090)

  // start():
  //   1. 检查二进制 (resources/mihomo/mihomo-windows-amd64.exe)
  //   2. 生成 config.yaml（含 proxies, proxy-groups, listeners）
  //   3. spawn(binary, ['-d', configDir])
  //   4. 轮询 GET /version 等待就绪（10s 超时，200ms 间隔）
  //   5. 通知 renderer

  // stop():
  //   SIGTERM → 5s 后 SIGKILL → 清理

  // config 生成:
  //   mixed-port: 0
  //   external-controller: 127.0.0.1:9090
  //   proxies: [用户配置的节点, ss/vmess/trojan/socks5/http]
  //   proxy-groups:
  //     - name: profile-xxx  type: select  proxies: [节点列表 + DIRECT]
  //   listeners:
  //     - name: socks-xxx  type: socks  port: 17891  proxy: profile-xxx

  // API 客户端:
  //   GET  /version → 健康检查
  //   GET  /proxies → 所有代理分组
  //   PUT  /proxies/{group} → { name: "节点名" } 切换节点
  //   GET  /proxies/{name}/delay?url=...&timeout=5000 → 测速
  //   GET  /traffic (WebSocket) → 流量统计

  // 边缘情况:
  //   mihomo 崩溃 → 自动重启 + 重置所有 Profile 的 proxy
  //   端口占用 → 尝试 +1 端口
  //   API 超时 → 重试 3 次
  //   配置语法错误 → catch stderr → 返回错误信息
}
```

### proxy-router.ts

```typescript
class ProxyRouter {
  // Map<profileId, port>, 起始端口17891, 上限17990 (100并发)
  assign(profileId: string): number  // 分配端口，已分配则返回已有
  release(profileId: string): void   // 释放端口
  getPort(profileId: string): number | undefined
}
```

### ProxyConfigPanel.tsx

```
在 ProfileForm Tab3:
  RadioGroup: 无代理 | HTTP | SOCKS5 | mihomo(Phase3)
  mihomo 模式下: 节点下拉选择 + [测速] 按钮
  非 mihomo: Host/Port/用户名/密码 输入
```

### MihomoDashboard.tsx

```
独立弹窗:
  - 启停按钮（显示状态指示灯）
  - 节点表格: 名称 · 类型 · 延迟 · 当前选中
  - [全部测速] [切换节点] 按钮
  - 实时日志（最近 100 行）
  - 流量统计图表
```

---

## Phase 4 — 完善与优化

| 功能 | 实现方式 |
|------|---------|
| Cookie 导入/导出 | `session.cookies` API + Netscape 格式 |
| 批量操作 | 批量创建(N个) / 批量打开/关闭/删除 |
| 分组管理 | 分组 CRUD + 拖拽 |
| 指纹验证 | 内嵌 FingerprintJS 验证页 |
| 代理测速 | mihomo delay API + 排序 |
| Profile 导入/导出 | JSON 文件（不含 cookie） |
| 自动更新 | electron-updater + GitHub Releases |
| 安装包 | electron-builder NSIS + portable |

---

## 依赖关系

```
Phase 1 ← Phase 2 ← Phase 3 ← Phase 4
  │         │         │         │
  ├ index   ├ preload ├ mihomo  ├ 批量/导出
  ├ DB+IPC  ├ patches ├ proxy   ├ 打包
  ├ windows ├ prng    ├ UI      └ 更新
  ├ renderer└ 需要    └ 需要
  └          Phase1    Phase1+2
             的IPC链   (preload传递
             路就绪     + session.setProxy)
```

## 文件约定

| 规则 | 说明 |
|------|------|
| 路径 | 所有路径相对于 `F:\EasyFingerBrowser` |
| TypeScript | 严格模式 strict: true |
| IPC 命名 | `domain:action` 如 `profile:create` |
| 别名 | `@/` → `src/` |
| 样式 | TailwindCSS 实用类，避免手写 CSS |
| 组件 | 函数组件 + TypeScript，Props 显式接口 |
| 状态 | Zustand，按 domain 拆分 |
| 错误处理 | IPC handler 统一 try/catch → `{ success, data?, error? }` |
