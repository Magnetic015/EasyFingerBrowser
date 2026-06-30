export type FingerprintOS = 'windows' | 'macos' | 'linux'

export interface FingerprintConfig {
  os: FingerprintOS
  userAgent: string
  screenWidth: number
  screenHeight: number
  screenDepth: number // 24 or 32
  timezone: string // IANA timezone, e.g. 'America/New_York'
  locale: string // e.g. 'en-US'
  languages: string[]
  webglVendor: string
  webglRenderer: string
  fonts: string[]
  deviceMemory: number // 2 | 4 | 8 | 16
  hardwareConcurrency: number // 2 | 4 | 8 | 16
  canvasNoise: boolean
  canvasNoiseLevel: number // 0.01 ~ 0.1
  audioNoise: boolean
  audioNoiseLevel: number // 0.0001 ~ 0.001
  webRTCEnabled: boolean
  doNotTrack: boolean
  clientRectsNoise: boolean
}

export type ProxyType = 'direct' | 'http' | 'socks5'

export interface ProxyConfig {
  type: ProxyType
  host: string
  port: number
  username?: string
  password?: string
  useMihomo: boolean
  mihomoNodeName?: string
  /** Runtime-only, assigned by MihomoManager/ProxyRouter; do not persist as source of truth. */
  mihomoSocksPort?: number
}

export type ProfileStatus = 'idle' | 'running' | 'error'

export interface Profile {
  id: string
  name: string
  group: string
  proxy: ProxyConfig
  fingerprint: FingerprintConfig
  status: ProfileStatus
  lastActiveWindowBounds?: {
    x: number
    y: number
    width: number
    height: number
  }
  createdAt: number
  updatedAt: number
  lastUsedAt: number | null
}

export type CreateProfileInput = Partial<Profile> & { name: string }

export interface RunningWindow {
  profileId: string
  bounds: {
    width: number
    height: number
    x?: number
    y?: number
  }
}

export interface FingerprintTemplate {
  id: string
  name: string
  description: string
  config: FingerprintConfig
}

export interface ApiResult<T> {
  success: boolean
  data?: T
  error?: string
}

export interface MihomoProxyInfo {
  name: string
  type: string
  now?: string
  delay?: number
}

export interface MihomoStatus {
  running: boolean
  version?: string
  apiUrl?: string
  activeProfileCount?: number
  assignedPorts?: number[]
  lastLogs?: string[]
  lastError?: string
}
