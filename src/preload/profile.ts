import { ipcRenderer } from 'electron'
import { FingerprintConfig } from '../shared/types'
import { patchNavigator } from './patches/navigator'
import { patchScreen } from './patches/screen'
import { patchCanvas } from './patches/canvas'
import { patchWebGL } from './patches/webgl'
import { patchAudio } from './patches/audio'
import { patchTimezone } from './patches/timezone'
import { patchWebRTC } from './patches/webrtc'

function applyFingerprintPatches(): void {
  let config: FingerprintConfig | null = null

  try {
    config = ipcRenderer.sendSync('preload:getFingerprintConfigSync')
  } catch {
    // Profile preload must run before page JS; if config is unavailable, skip safely.
  }

  if (!config) return
  ;(window as any).__FINGERPRINT_CONFIG__ = config

  const patches: Array<[string, (config: FingerprintConfig) => void]> = [
    ['navigator', patchNavigator],
    ['screen', patchScreen],
    ['canvas', patchCanvas],
    ['webgl', patchWebGL],
    ['audio', patchAudio],
    ['timezone', patchTimezone],
    ['webrtc', patchWebRTC],
  ]

  for (const [name, patch] of patches) {
    try {
      patch(config)
    } catch (err) {
      console.warn(`[EasyFingerBrowser] ${name} 指纹补丁失败`, err)
    }
  }

  console.log('[EasyFingerBrowser] 指纹注入完成:', config.os, config.timezone)
}

applyFingerprintPatches()
