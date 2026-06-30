import { FingerprintConfig } from '../../shared/types'

export function patchTimezone(config: FingerprintConfig): void {
  const originalResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions
  Intl.DateTimeFormat.prototype.resolvedOptions = function () {
    const result = originalResolvedOptions.call(this)
    result.timeZone = config.timezone
    return result
  }

  Date.prototype.getTimezoneOffset = function () {
    return calculateTimezoneOffset(config.timezone, this.getTime())
  }
}

/**
 * 使用 Intl 计算指定 IANA 时区在给定时间戳的 UTC 偏移（分钟）。
 * 支持 DST（夏令时）。返回值语义与 Date#getTimezoneOffset 一致：UTC - local。
 */
function calculateTimezoneOffset(ianaZone: string, timestamp: number): number {
  try {
    const date = new Date(timestamp)
    const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }))
    const tzDate = new Date(date.toLocaleString('en-US', { timeZone: ianaZone }))
    return (utcDate.getTime() - tzDate.getTime()) / 60000
  } catch {
    return 0
  }
}
