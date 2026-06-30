import { FingerprintConfig } from '../../shared/types'

export function patchWebRTC(config: FingerprintConfig): void {
  if (config.webRTCEnabled) return

  const OriginalRTCPeerConnection =
    (window as any).RTCPeerConnection ||
    (window as any).webkitRTCPeerConnection ||
    (window as any).mozRTCPeerConnection

  if (!OriginalRTCPeerConnection) return

  const blockedHandlers = new WeakMap<EventListenerOrEventListenerObject, EventListener>()

  class PatchedRTCPeerConnection extends OriginalRTCPeerConnection {
    constructor(configuration?: RTCConfiguration) {
      super({
        ...configuration,
        iceServers: [],
        iceCandidatePoolSize: 0,
      })
    }

    addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
      if (type !== 'icecandidate' || !listener) {
        return super.addEventListener(type, listener, options)
      }

      const wrapped = function (this: RTCPeerConnection, event: Event) {
        const candidate = (event as RTCPeerConnectionIceEvent).candidate
        if (candidate) return

        if (typeof listener === 'function') {
          listener.call(this, event)
        } else {
          listener.handleEvent(event)
        }
      } as EventListener

      blockedHandlers.set(listener, wrapped)
      super.addEventListener(type, wrapped, options)
    }

    removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
      if (type === 'icecandidate' && listener) {
        const wrapped = blockedHandlers.get(listener)
        if (wrapped) {
          super.removeEventListener(type, wrapped, options)
          blockedHandlers.delete(listener)
          return
        }
      }
      super.removeEventListener(type, listener, options)
    }

    set onicecandidate(handler: ((this: RTCPeerConnection, ev: RTCPeerConnectionIceEvent) => any) | null) {
      const wrapped = handler
        ? ((event: RTCPeerConnectionIceEvent) => {
            if (event.candidate) return
            handler.call(this as unknown as RTCPeerConnection, event)
          })
        : null
      Object.getOwnPropertyDescriptor(OriginalRTCPeerConnection.prototype, 'onicecandidate')?.set?.call(this, wrapped)
    }

    get onicecandidate(): ((this: RTCPeerConnection, ev: RTCPeerConnectionIceEvent) => any) | null {
      return Object.getOwnPropertyDescriptor(OriginalRTCPeerConnection.prototype, 'onicecandidate')?.get?.call(this) || null
    }
  }

  ;(window as any).RTCPeerConnection = PatchedRTCPeerConnection
  if ((window as any).webkitRTCPeerConnection) {
    ;(window as any).webkitRTCPeerConnection = PatchedRTCPeerConnection
  }
  if ((window as any).mozRTCPeerConnection) {
    ;(window as any).mozRTCPeerConnection = PatchedRTCPeerConnection
  }

  try {
    if (navigator.mediaDevices?.enumerateDevices) {
      const originalEnumerateDevices = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices)
      navigator.mediaDevices.enumerateDevices = async () => {
        const devices = await originalEnumerateDevices()
        return devices.map((device) => ({
          deviceId: '',
          kind: device.kind,
          label: '',
          groupId: '',
          toJSON() {
            return {
              deviceId: '',
              kind: device.kind,
              label: '',
              groupId: '',
            }
          },
        }) as MediaDeviceInfo)
      }
    }
  } catch {
    // Some Chromium builds may expose mediaDevices as readonly.
  }
}
