import {
  ApiResult,
  Profile,
  CreateProfileInput,
  FingerprintTemplate,
  RunningWindow,
  FingerprintConfig,
  MihomoProxyInfo,
  MihomoStatus,
} from '../shared/types'

interface ProfileAPI {
  list(group?: string): Promise<ApiResult<Profile[]>>
  get(id: string): Promise<ApiResult<Profile>>
  create(data: CreateProfileInput): Promise<ApiResult<Profile>>
  update(id: string, data: Partial<Profile>): Promise<ApiResult<Profile>>
  delete(id: string): Promise<ApiResult<void>>
  duplicate(id: string): Promise<ApiResult<Profile>>
}

interface WindowAPI {
  open(id: string): Promise<ApiResult<void>>
  close(id: string): Promise<ApiResult<void>>
  list(): Promise<ApiResult<RunningWindow[]>>
  closeAll(): Promise<ApiResult<void>>
}

interface TemplateAPI {
  list(): Promise<ApiResult<FingerprintTemplate[]>>
}

interface MihomoAPI {
  status(): Promise<ApiResult<MihomoStatus>>
  start(): Promise<ApiResult<MihomoStatus>>
  stop(): Promise<ApiResult<MihomoStatus>>
  restart(): Promise<ApiResult<MihomoStatus>>
  proxies(): Promise<ApiResult<MihomoProxyInfo[]>>
  testDelay(nodeName: string): Promise<ApiResult<number>>
  selectProxy(groupName: string, nodeName: string): Promise<ApiResult<void>>
}

interface ElectronAPI {
  profileAPI: ProfileAPI
  windowAPI: WindowAPI
  templateAPI: TemplateAPI
  mihomoAPI: MihomoAPI
  onWindowStateChanged(callback: (data: { profileId: string; status: string }) => void): () => void
  onMihomoStatusChanged(callback: (data: MihomoStatus) => void): () => void
  getFingerprintConfig(): Promise<FingerprintConfig | null>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
    __FINGERPRINT_CONFIG__?: FingerprintConfig
  }
}
