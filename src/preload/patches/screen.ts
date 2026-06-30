import { FingerprintConfig } from '../../shared/types'

export function patchScreen(config: FingerprintConfig): void {
  // 屏幕尺寸 — 在 preload 中定义 getter，页面 JS 无法绕过
  Object.defineProperties(screen, {
    width: { get: () => config.screenWidth, configurable: true },
    height: { get: () => config.screenHeight, configurable: true },
    availWidth: { get: () => config.screenWidth, configurable: true },
    availHeight: { get: () => config.screenHeight - 40, configurable: true }, // 任务栏
    colorDepth: { get: () => config.screenDepth, configurable: true },
    pixelDepth: { get: () => config.screenDepth, configurable: true },
  })

  // 覆写 window.innerWidth / innerHeight（受 viewport 影响，仅做初始推荐值）
  // 注意：这些值在页面加载过程中可能被浏览器重新计算
  // 这里仅设置初始值，更可靠的方案是监听 resize 事件
  if (window.innerWidth !== config.screenWidth) {
    Object.defineProperty(window, 'innerWidth', {
      get: () => config.screenWidth,
      configurable: true,
    })
    Object.defineProperty(window, 'innerHeight', {
      get: () => config.screenHeight,
      configurable: true,
    })
  }

  // screenX / screenY — 窗口位置
  Object.defineProperties(screen, {
    availLeft: { get: () => 0, configurable: true },
    availTop: { get: () => 0, configurable: true },
  })
}
