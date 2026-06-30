import { FingerprintConfig } from '../../shared/types'

export function patchWebGL(config: FingerprintConfig): void {
  // WebGL 1.0
  const originalGetParameter = WebGLRenderingContext.prototype.getParameter
  WebGLRenderingContext.prototype.getParameter = function (
    this: WebGLRenderingContext,
    param: number
  ) {
    // UNMASKED_VENDOR_WEBGL
    if (param === 37445) {
      return config.webglVendor || 'Google Inc.'
    }
    // UNMASKED_RENDERER_WEBGL
    if (param === 37446) {
      return config.webglRenderer || 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0)'
    }
    return originalGetParameter.call(this, param)
  }

  // WebGL 2.0
  if (typeof WebGL2RenderingContext !== 'undefined') {
    const originalGetParameter2 = WebGL2RenderingContext.prototype.getParameter
    WebGL2RenderingContext.prototype.getParameter = function (
      this: WebGL2RenderingContext,
      param: number
    ) {
      if (param === 37445) {
        return config.webglVendor || 'Google Inc.'
      }
      if (param === 37446) {
        return config.webglRenderer || 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0)'
      }
      return originalGetParameter2.call(this, param)
    }
  }

  // 拦截 getExtension 屏蔽 WEBGL_debug_renderer_info
  // 多数网站通过这个扩展而非直接 getParameter 获取 GPU 信息
  const originalGetExtension = WebGLRenderingContext.prototype.getExtension
  WebGLRenderingContext.prototype.getExtension = function (name: string) {
    if (name === 'WEBGL_debug_renderer_info') return null
    return originalGetExtension.call(this, name)
  }

  if (typeof WebGL2RenderingContext !== 'undefined') {
    const originalGetExtension2 = WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension = function (name: string) {
      if (name === 'WEBGL_debug_renderer_info') return null
      return originalGetExtension2.call(this, name)
    }
  }

  // 可选: 屏蔽 WebGL 图形驱动信息（防止通过其他方式推导 GPU）
  const originalGetSupportedExtensions =
    WebGLRenderingContext.prototype.getSupportedExtensions
  WebGLRenderingContext.prototype.getSupportedExtensions = function () {
    const exts = originalGetSupportedExtensions.call(this)
    if (exts) {
      return exts.filter((ext) => ext !== 'WEBGL_debug_renderer_info')
    }
    return exts
  }

  if (typeof WebGL2RenderingContext !== 'undefined') {
    const originalGetSupportedExtensions2 =
      WebGL2RenderingContext.prototype.getSupportedExtensions
    WebGL2RenderingContext.prototype.getSupportedExtensions = function () {
      const exts = originalGetSupportedExtensions2.call(this)
      if (exts) {
        return exts.filter((ext) => ext !== 'WEBGL_debug_renderer_info')
      }
      return exts
    }
  }
}
