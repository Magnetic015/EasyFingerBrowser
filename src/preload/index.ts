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

  templateAPI: {
    list: () => ipcRenderer.invoke('template:list'),
  },

  mihomoAPI: {
    status: () => ipcRenderer.invoke('mihomo:status'),
    start: () => ipcRenderer.invoke('mihomo:start'),
    stop: () => ipcRenderer.invoke('mihomo:stop'),
    restart: () => ipcRenderer.invoke('mihomo:restart'),
    proxies: () => ipcRenderer.invoke('mihomo:proxies'),
    testDelay: (nodeName: string) => ipcRenderer.invoke('mihomo:testDelay', nodeName),
    selectProxy: (groupName: string, nodeName: string) =>
      ipcRenderer.invoke('mihomo:selectProxy', groupName, nodeName),
  },

  onWindowStateChanged: (callback: (data: any) => void) => {
    const handler = (_event: any, data: any) => callback(data)
    ipcRenderer.on('window:stateChanged', handler)
    return () => ipcRenderer.removeListener('window:stateChanged', handler)
  },

  onMihomoStatusChanged: (callback: (data: any) => void) => {
    const handler = (_event: any, data: any) => callback(data)
    ipcRenderer.on('mihomo:statusChanged', handler)
    return () => ipcRenderer.removeListener('mihomo:statusChanged', handler)
  },

  getFingerprintConfig: () => ipcRenderer.invoke('preload:getFingerprintConfig'),
})
