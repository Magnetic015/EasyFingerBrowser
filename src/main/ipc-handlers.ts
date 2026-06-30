import { IpcMainEvent, IpcMainInvokeEvent, ipcMain } from 'electron'
import { ProfileRepo } from './profile-repo'
import { WindowManager } from './windows'
import { getBuiltinTemplates } from './templates'
import { getFingerprintConfig } from './fingerprint-store'
import { MihomoManager } from './mihomo-manager'

type IpcEvent = IpcMainEvent | IpcMainInvokeEvent

export function registerIpcHandlers(
  repo: ProfileRepo,
  wm: WindowManager,
  mihomo: MihomoManager,
  isManagementSender: (senderId: number) => boolean
): void {
  function requireManagementSender(event: IpcEvent): void {
    if (!isManagementSender(event.sender.id)) {
      throw new Error('Unauthorized IPC sender')
    }
  }

  function wrap<T>(fn: () => T): { success: true; data: T } | { success: false; error: string } {
    try {
      return { success: true, data: fn() }
    } catch (e) {
      return { success: false, error: errorMessage(e) }
    }
  }

  async function wrapAsync<T>(fn: () => Promise<T>): Promise<{ success: true; data: T } | { success: false; error: string }> {
    try {
      return { success: true, data: await fn() }
    } catch (e) {
      return { success: false, error: errorMessage(e) }
    }
  }

  ipcMain.handle('profile:list', (event, group?: string) =>
    wrap(() => {
      requireManagementSender(event)
      return repo.list(group)
    }))

  ipcMain.handle('profile:get', (event, id: string) =>
    wrap(() => {
      requireManagementSender(event)
      return repo.getById(id)
    }))

  ipcMain.handle('profile:create', (event, data: any) =>
    wrap(() => {
      requireManagementSender(event)
      return repo.create(data)
    }))

  ipcMain.handle('profile:update', (event, id: string, data: any) =>
    wrap(() => {
      requireManagementSender(event)
      return repo.update(id, data)
    }))

  ipcMain.handle('profile:delete', (event, id: string) =>
    wrap(() => {
      requireManagementSender(event)
      repo.delete(id)
      wm.close(id)
    }))

  ipcMain.handle('profile:duplicate', (event, id: string) =>
    wrap(() => {
      requireManagementSender(event)
      return repo.duplicate(id)
    }))

  ipcMain.handle('window:open', (event, profileId: string) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      await wm.open(profileId)
    }))

  ipcMain.handle('window:close', (event, profileId: string) =>
    wrap(() => {
      requireManagementSender(event)
      wm.close(profileId)
    }))

  ipcMain.handle('window:list', (event) =>
    wrap(() => {
      requireManagementSender(event)
      return wm.getRunning()
    }))

  ipcMain.handle('window:closeAll', (event) =>
    wrap(() => {
      requireManagementSender(event)
      wm.closeAll()
    }))

  ipcMain.handle('template:list', (event) =>
    wrap(() => {
      requireManagementSender(event)
      return getBuiltinTemplates()
    }))

  ipcMain.handle('mihomo:status', (event) =>
    wrap(() => {
      requireManagementSender(event)
      return mihomo.getStatus()
    }))

  ipcMain.handle('mihomo:start', (event) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      return mihomo.start()
    }))

  ipcMain.handle('mihomo:stop', (event) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      return mihomo.stop()
    }))

  ipcMain.handle('mihomo:restart', (event) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      return mihomo.restart()
    }))

  ipcMain.handle('mihomo:proxies', (event) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      return mihomo.getProxies()
    }))

  ipcMain.handle('mihomo:testDelay', (event, nodeName: string) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      if (!nodeName || nodeName.length > 200) throw new Error('Invalid mihomo node name')
      return mihomo.testDelay(nodeName)
    }))

  ipcMain.handle('mihomo:selectProxy', (event, groupName: string, nodeName: string) =>
    wrapAsync(async () => {
      requireManagementSender(event)
      if (!groupName || !nodeName) throw new Error('Invalid mihomo proxy selection')
      await mihomo.switchProxy(groupName, nodeName)
    }))

  // 同步 IPC: profile preload 同步获取指纹配置（页面 JS 执行前）
  ipcMain.on('preload:getFingerprintConfigSync', (event) => {
    const config = getFingerprintConfig(event.sender.id)
    event.returnValue = config || null
  })

  // 异步 IPC: 仅返回当前 webContents 已绑定的指纹配置（用于诊断/验证）
  ipcMain.handle('preload:getFingerprintConfig', (event) => {
    const config = getFingerprintConfig(event.sender.id)
    return config || null
  })
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
