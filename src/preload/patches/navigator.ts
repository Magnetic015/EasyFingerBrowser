import { FingerprintConfig } from '../../shared/types'

export function patchNavigator(config: FingerprintConfig): void {
  const os =
    config.os === 'windows' ? 'Win32' : config.os === 'macos' ? 'MacIntel' : 'Linux x86_64'

  // 1. webdriver → false (反检测关键)
  Object.defineProperty(navigator, 'webdriver', {
    get: () => false,
    configurable: true,
  })

  // 2. platform
  Object.defineProperty(navigator, 'platform', {
    get: () => os,
    configurable: true,
  })

  // 3. languages
  Object.defineProperty(navigator, 'languages', {
    get: () => [...config.languages],
    configurable: true,
  })

  // 4. language
  Object.defineProperty(navigator, 'language', {
    get: () => config.locale,
    configurable: true,
  })

  // 5. hardwareConcurrency
  Object.defineProperty(navigator, 'hardwareConcurrency', {
    get: () => config.hardwareConcurrency,
    configurable: true,
  })

  // 6. deviceMemory (Chrome only)
  Object.defineProperty(navigator, 'deviceMemory', {
    get: () => config.deviceMemory,
    configurable: true,
  })

  // 7. doNotTrack
  Object.defineProperty(navigator, 'doNotTrack', {
    get: () => (config.doNotTrack ? '1' : null),
    configurable: true,
  })

  // 8. maxTouchPoints
  Object.defineProperty(navigator, 'maxTouchPoints', {
    get: () => 0,
    configurable: true,
  })

  // 9. userAgent
  Object.defineProperty(navigator, 'userAgent', {
    get: () => config.userAgent,
    configurable: true,
  })

  // 10. appVersion
  Object.defineProperty(navigator, 'appVersion', {
    get: () => extractVersionFromUA(config.userAgent),
    configurable: true,
  })

  // 11. appName
  Object.defineProperty(navigator, 'appName', {
    get: () => 'Netscape',
    configurable: true,
  })

  // 12. appCodeName
  Object.defineProperty(navigator, 'appCodeName', {
    get: () => 'Mozilla',
    configurable: true,
  })

  // 13. product
  Object.defineProperty(navigator, 'product', {
    get: () => 'Gecko',
    configurable: true,
  })

  // 14. productSub
  Object.defineProperty(navigator, 'productSub', {
    get: () => '20100101',
    configurable: true,
  })

  // 15. vendor
  Object.defineProperty(navigator, 'vendor', {
    get: () => (config.userAgent.includes('Chrome') ? 'Google Inc.' : ''),
    configurable: true,
  })

  // 16. oscpu (Firefox only)
  try {
    Object.defineProperty((navigator as any), 'oscpu', {
      get: () => {
        if (config.os === 'windows') return 'Windows NT 10.0; Win64; x64'
        if (config.os === 'macos') return 'Intel Mac OS X 10_15_7'
        return 'Linux x86_64'
      },
      configurable: true,
    })
  } catch {
    // Not supported in this browser engine
  }
}

function extractVersionFromUA(ua: string): string {
  return ua.replace(/^Mozilla\//, '')
}
