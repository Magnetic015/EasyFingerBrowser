import { FingerprintConfig } from '../../shared/types'
import { hashCode, createPRNG } from './prng'

export function patchAudio(config: FingerprintConfig): void {
  if (!config.audioNoise) return

  const seed = hashCode(JSON.stringify(config))

  const originalGetChannelData = AudioBuffer.prototype.getChannelData
  AudioBuffer.prototype.getChannelData = function (channel: number) {
    const data = originalGetChannelData.call(this, channel)
    if (!data) return data

    const noiseLength = Math.min(100, data.length - 1)
    const prng = createPRNG(seed + channel)

    for (let i = data.length - noiseLength; i < data.length; i++) {
      if (i >= 0) {
        data[i] += (prng.next() - 0.5) * config.audioNoiseLevel * 0.01
      }
    }
    return data
  }

  try {
    const originalGetFloatFrequencyData = AnalyserNode.prototype.getFloatFrequencyData
    AnalyserNode.prototype.getFloatFrequencyData = function (array: Float32Array<ArrayBuffer>) {
      originalGetFloatFrequencyData.call(this, array)
      const prng = createPRNG(seed + 1)
      for (let i = 0; i < array.length; i++) {
        if (i % 8 === 0) {
          array[i] += (prng.next() - 0.5) * 0.1
        }
      }
    }
  } catch {
    // AnalyserNode may be unavailable in some Chromium contexts.
  }
}
