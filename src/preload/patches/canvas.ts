import { FingerprintConfig } from '../../shared/types'
import { hashCode, createPRNG } from './prng'

export function patchCanvas(config: FingerprintConfig): void {
  const seed = hashCode(JSON.stringify(config))
  const noiseLevel = config.canvasNoiseLevel

  if (config.canvasNoise) {
    const originalToDataURL = HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL = function (type?: string, quality?: any) {
      return withNoisyCanvas(this, seed, noiseLevel, () =>
        originalToDataURL.call(this, type, quality)
      )
    }

    const originalToBlob = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback, type?: string, quality?: any) {
      return withNoisyCanvas(this, seed, noiseLevel, () =>
        originalToBlob.call(this, callback, type, quality)
      )
    }

    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData
    CanvasRenderingContext2D.prototype.getImageData = function (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      settings?: ImageDataSettings
    ) {
      const imageData = originalGetImageData.call(this, sx, sy, sw, sh, settings)
      if (!imageData) return imageData
      return addNoiseToPixelData(imageData, seed, noiseLevel)
    }

    const originalMeasureText = CanvasRenderingContext2D.prototype.measureText
    CanvasRenderingContext2D.prototype.measureText = function (text: string) {
      const metrics = originalMeasureText.call(this, text)
      if (!metrics) return metrics

      const textSeed = seed + hashCode(String(text || ''))
      const prng = createPRNG(textSeed)
      const noise = 1 + (prng.next() - 0.5) * noiseLevel * 2

      return new Proxy(metrics, {
        get(target, prop) {
          if (prop === 'width') return target.width * noise
          return (target as any)[prop]
        },
      })
    }
  }

  if (config.clientRectsNoise) {
    const originalGetClientRects = Element.prototype.getClientRects
    Element.prototype.getClientRects = function () {
      const rects = originalGetClientRects.apply(this)
      if (!rects || rects.length === 0) return rects

      const prng = createPRNG(seed + hashCode(this.tagName || ''))
      const noise = (prng.next() - 0.5) * 0.5
      const noisyRects = Array.from(rects).map(
        (rect) =>
          new DOMRect(
            rect.x + noise,
            rect.y + noise,
            rect.width,
            rect.height
          )
      )
      return createDOMRectList(noisyRects)
    }
  }
}

function withNoisyCanvas<T>(
  canvas: HTMLCanvasElement,
  seed: number,
  level: number,
  callback: () => T
): T {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || canvas.width === 0 || canvas.height === 0) return callback()

  const width = canvas.width
  const height = canvas.height
  let imageData: ImageData
  try {
    imageData = ctx.getImageData(0, 0, width, height)
  } catch {
    return callback()
  }
  const noisy = addNoiseToPixelData(imageData, seed, level)

  ctx.putImageData(noisy, 0, 0)
  try {
    return callback()
  } finally {
    ctx.putImageData(imageData, 0, 0)
  }
}

function addNoiseToPixelData(
  imageData: ImageData,
  seed: number,
  level: number
): ImageData {
  const data = imageData.data
  const pixelCount = data.length / 4
  const step = Math.max(1, Math.floor(pixelCount / 1000))

  for (let i = 0; i < pixelCount; i += step) {
    const idx = i * 4
    const pixelPrng = createPRNG(seed + i)
    const rNoise = Math.round((pixelPrng.next() - 0.5) * 2 * level * 255)
    const bNoise = Math.round((pixelPrng.next() - 0.5) * 2 * level * 255)
    const gNoise = Math.round((pixelPrng.next() - 0.5) * level * 10)

    data[idx] = clamp(data[idx] + rNoise, 0, 255)
    data[idx + 1] = clamp(data[idx + 1] + gNoise, 0, 255)
    data[idx + 2] = clamp(data[idx + 2] + bNoise, 0, 255)
  }

  return imageData
}

function createDOMRectList(rects: DOMRect[]): DOMRectList {
  const list: any = {
    length: rects.length,
    item: (index: number) => rects[index] ?? null,
    [Symbol.iterator]: function* () {
      yield* rects
    },
  }

  rects.forEach((rect, index) => {
    list[index] = rect
  })

  return list as DOMRectList
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
