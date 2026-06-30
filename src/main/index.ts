import { app, BrowserWindow } from 'electron'
import path from 'path'
import { initDatabase, closeDatabase } from './database'
import { ProfileRepo } from './profile-repo'
import { registerIpcHandlers } from './ipc-handlers'
import { WindowManager } from './windows'
import { MihomoManager } from './mihomo-manager'

let mainWindow: BrowserWindow | null = null

const db = initDatabase(app.getPath('userData'))
const repo = new ProfileRepo(db)
const notifyRenderer = (channel: string, data: any) => {
  mainWindow?.webContents.send(channel, data)
}
const mihomo = new MihomoManager(notifyRenderer)
const wm = new WindowManager(repo, mihomo, notifyRenderer)

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    title: 'EasyFingerBrowser - 指纹浏览器',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedManagementUrl(url)) {
      event.preventDefault()
    }
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

function isAllowedManagementUrl(url: string): boolean {
  if (url.startsWith('file://')) return true
  if (process.env.ELECTRON_RENDERER_URL) {
    return url.startsWith(process.env.ELECTRON_RENDERER_URL)
  }
  return false
}

app.whenReady().then(() => {
  registerIpcHandlers(repo, wm, mihomo, (senderId) => {
    return !!mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.id === senderId
  })
  mainWindow = createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  // fire-and-forget; MihomoManager itself uses a kill timeout fallback.
  mihomo.stop().catch(() => {})
  closeDatabase(db)
})
