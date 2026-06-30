import { FingerprintConfig } from '../shared/types'

/**
 * WebContents ID → FingerprintConfig 映射
 * 主进程在创建窗口时将配置写入此 Map
 * preload 通过 sendSync 同步读取（在页面 JS 执行前完成）
 */
const configStore: Map<number, FingerprintConfig> = new Map()

export function setFingerprintConfig(
  webContentsId: number,
  config: FingerprintConfig
): void {
  configStore.set(webContentsId, config)
}

export function getFingerprintConfig(
  webContentsId: number
): FingerprintConfig | undefined {
  return configStore.get(webContentsId)
}

export function removeFingerprintConfig(webContentsId: number): void {
  configStore.delete(webContentsId)
}
