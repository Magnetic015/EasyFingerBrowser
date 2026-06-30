import { BrowserWindow, session, Session } from 'electron'
import path from 'path'
import { Profile } from '../shared/types'
import { ProfileRepo } from './profile-repo'
import { removeFingerprintConfig, setFingerprintConfig } from './fingerprint-store'
import { MihomoManager } from './mihomo-manager'

export class WindowManager {
  private windows: Map<string, BrowserWindow> = new Map()

  constructor(
    private repo: ProfileRepo,
    private mihomo: MihomoManager,
    private notify: (channel: string, data: any) => void
  ) {}

  async open(profileId: string): Promise<void> {
    const existing = this.windows.get(profileId)
    if (existing && !existing.isDestroyed()) {
      existing.focus()
      return
    }

    const profile = this.repo.getById(profileId)
    if (!profile) {
      throw new Error(`Profile not found: ${profileId}`)
    }

    const partition = `persist:profile-${profileId}`
    const ses = session.fromPartition(partition)

    try {
      await this.applyProxy(ses, profile)
    } catch (err) {
      console.error(`Failed to set proxy for profile ${profileId}:`, err)
      this.repo.update(profileId, { status: 'error' })
      throw err
    }

    const preloadPath = path.join(__dirname, '../preload/profile.js')
    const bounds = profile.lastActiveWindowBounds
    const win = new BrowserWindow({
      width: bounds?.width ?? profile.fingerprint.screenWidth,
      height: bounds?.height ?? profile.fingerprint.screenHeight,
      x: bounds?.x,
      y: bounds?.y,
      webPreferences: {
        session: ses,
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    })

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    setFingerprintConfig(win.webContents.id, profile.fingerprint)
    win.loadURL('about:blank')

    win.on('close', () => {
      this.handleClosed(profileId, win).catch((err) => {
        console.error('Error during window close cleanup:', err)
      })
    })

    this.windows.set(profileId, win)
    this.repo.update(profileId, { status: 'running', lastUsedAt: Date.now() })
    this.notify('window:stateChanged', { profileId, status: 'running' })
  }

  private async handleClosed(profileId: string, win: BrowserWindow): Promise<void> {
    try {
      const bounds = win.getBounds()
      this.repo.update(profileId, {
        lastActiveWindowBounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        status: 'idle',
        lastUsedAt: Date.now(),
      })
    } catch (err) {
      console.error('Error saving window state:', err)
    }

    removeFingerprintConfig(win.webContents.id)
    if (this.windows.get(profileId) === win) {
      this.windows.delete(profileId)
      await this.mihomo.releaseProfile(profileId)
      this.notify('window:stateChanged', { profileId, status: 'closed' })
    }
  }

  private async applyProxy(ses: Session, p: Profile): Promise<void> {
    const proxy = p.proxy
    if (proxy.useMihomo) {
      const port = await this.mihomo.ensureProfileProxy(p)
      await ses.setProxy({
        proxyRules: `socks5=127.0.0.1:${port}`,
        proxyBypassRules: '<local>',
      })
      return
    }

    if (proxy.type === 'direct') return

    const { host, port, type, username, password } = proxy
    if (!host || !port) return

    let proxyRules = ''
    const authPart = username ? `${username}:${password}@` : ''

    if (type === 'http') {
      proxyRules = `http=${authPart}${host}:${port}`
    } else if (type === 'socks5') {
      proxyRules = `socks5=${authPart}${host}:${port}`
    }

    if (proxyRules) {
      await ses.setProxy({ proxyRules, proxyBypassRules: '<local>' })
    }
  }

  close(profileId: string): void {
    const win = this.windows.get(profileId)
    if (win && !win.isDestroyed()) {
      win.close()
      return
    }

    try {
      this.repo.update(profileId, { status: 'idle' })
    } catch {
      // Profile might already be deleted
    }
    this.windows.delete(profileId)
    this.mihomo.releaseProfile(profileId).catch(() => {})
    this.notify('window:stateChanged', { profileId, status: 'closed' })
  }

  closeAll(): void {
    for (const id of Array.from(this.windows.keys())) {
      this.close(id)
    }
  }

  getRunning(): Array<{ profileId: string; bounds: { width: number; height: number; x?: number; y?: number } }> {
    const result: Array<{ profileId: string; bounds: { width: number; height: number; x?: number; y?: number } }> = []
    for (const [id, win] of Array.from(this.windows.entries())) {
      if (!win.isDestroyed()) {
        const b = win.getBounds()
        result.push({ profileId: id, bounds: { x: b.x, y: b.y, width: b.width, height: b.height } })
      }
    }
    return result
  }
}
