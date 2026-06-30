import Database from 'better-sqlite3'
import { v4 as uuidv4 } from 'uuid'
import { Profile, CreateProfileInput, FingerprintConfig, ProxyConfig } from '../shared/types'

function defaultFingerprint(): FingerprintConfig {
  return {
    os: 'windows',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    screenWidth: 1920,
    screenHeight: 1080,
    screenDepth: 24,
    timezone: 'Asia/Shanghai',
    locale: 'zh-CN',
    languages: ['zh-CN', 'zh'],
    webglVendor: 'Google Inc.',
    webglRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0)',
    fonts: ['Arial', 'Calibri', 'Consolas', 'Microsoft YaHei', 'Segoe UI', 'SimSun'],
    deviceMemory: 8,
    hardwareConcurrency: 8,
    canvasNoise: true,
    canvasNoiseLevel: 0.05,
    audioNoise: true,
    audioNoiseLevel: 0.0001,
    webRTCEnabled: false,
    doNotTrack: false,
    clientRectsNoise: false,
  }
}

function defaultProxy(): ProxyConfig {
  return {
    type: 'direct',
    host: '',
    port: 0,
    useMihomo: false,
  }
}

function toProfile(row: any): Profile {
  return {
    id: row.id,
    name: row.name,
    group: row.group_name,
    proxy: {
      type: row.proxy_type,
      host: row.proxy_host,
      port: row.proxy_port,
      username: row.proxy_username || undefined,
      password: row.proxy_password || undefined,
      useMihomo: !!row.proxy_use_mihomo,
      mihomoNodeName: row.proxy_mihomo_node || undefined,
    },
    fingerprint: {
      os: row.fp_os,
      userAgent: row.fp_user_agent,
      screenWidth: row.fp_screen_w,
      screenHeight: row.fp_screen_h,
      screenDepth: row.fp_screen_depth,
      timezone: row.fp_timezone,
      locale: row.fp_locale,
      languages: safeJsonParse(row.fp_languages, ['en-US']),
      webglVendor: row.fp_webgl_vendor,
      webglRenderer: row.fp_webgl_renderer,
      fonts: safeJsonParse(row.fp_fonts, []),
      deviceMemory: row.fp_device_memory,
      hardwareConcurrency: row.fp_hardware_conc,
      canvasNoise: !!row.fp_canvas_noise,
      canvasNoiseLevel: row.fp_canvas_noise_level,
      audioNoise: !!row.fp_audio_noise,
      audioNoiseLevel: row.fp_audio_noise_level,
      webRTCEnabled: !!row.fp_webrtc_enabled,
      doNotTrack: !!row.fp_do_not_track,
      clientRectsNoise: !!row.fp_client_rects_noise,
    },
    status: row.status,
    lastActiveWindowBounds: row.last_bounds ? safeJsonParse(row.last_bounds) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUsedAt: row.last_used_at,
  }
}

function safeJsonParse(str: string, fallback?: any): any {
  try {
    return JSON.parse(str)
  } catch {
    return fallback !== undefined ? fallback : str
  }
}

export class ProfileRepo {
  constructor(private db: Database.Database) {}

  list(group?: string): Profile[] {
    let sql = 'SELECT * FROM profiles'
    const params: any[] = []
    if (group) {
      sql += ' WHERE group_name = ?'
      params.push(group)
    }
    sql += ' ORDER BY updated_at DESC'
    const rows = this.db.prepare(sql).all(...params) as any[]
    return rows.map(toProfile)
  }

  getById(id: string): Profile | undefined {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as any
    return row ? toProfile(row) : undefined
  }

  create(input: CreateProfileInput): Profile {
    const id = uuidv4()
    const now = Date.now()
    const fp = input.fingerprint || defaultFingerprint()
    const proxy = input.proxy || defaultProxy()

    this.db
      .prepare(
        `INSERT INTO profiles (
          id, name, group_name,
          proxy_type, proxy_host, proxy_port, proxy_username, proxy_password,
          proxy_use_mihomo, proxy_mihomo_node,
          fp_os, fp_user_agent, fp_screen_w, fp_screen_h, fp_screen_depth,
          fp_timezone, fp_locale, fp_languages,
          fp_webgl_vendor, fp_webgl_renderer, fp_fonts,
          fp_device_memory, fp_hardware_conc,
          fp_canvas_noise, fp_canvas_noise_level,
          fp_audio_noise, fp_audio_noise_level,
          fp_webrtc_enabled, fp_do_not_track, fp_client_rects_noise,
          status, created_at, updated_at
        ) VALUES (
          ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?
        )`
      )
      .run(
        id,
        input.name || 'New Profile',
        input.group || '默认',
        proxy.type,
        proxy.host,
        proxy.port,
        proxy.username || '',
        proxy.password || '',
        proxy.useMihomo ? 1 : 0,
        proxy.mihomoNodeName || '',
        fp.os,
        fp.userAgent,
        fp.screenWidth,
        fp.screenHeight,
        fp.screenDepth,
        fp.timezone,
        fp.locale,
        JSON.stringify(fp.languages),
        fp.webglVendor,
        fp.webglRenderer,
        JSON.stringify(fp.fonts),
        fp.deviceMemory,
        fp.hardwareConcurrency,
        fp.canvasNoise ? 1 : 0,
        fp.canvasNoiseLevel,
        fp.audioNoise ? 1 : 0,
        fp.audioNoiseLevel,
        fp.webRTCEnabled ? 1 : 0,
        fp.doNotTrack ? 1 : 0,
        fp.clientRectsNoise ? 1 : 0,
        'idle',
        now,
        now
      )
    return this.getById(id)!
  }

  update(id: string, data: Partial<Profile>): Profile {
    const sets: string[] = []
    const vals: any[] = []

    if (data.name !== undefined) { sets.push('name = ?'); vals.push(data.name) }
    if (data.group !== undefined) { sets.push('group_name = ?'); vals.push(data.group) }

    if (data.proxy !== undefined) {
      const p = data.proxy
      sets.push('proxy_type = ?'); vals.push(p.type)
      sets.push('proxy_host = ?'); vals.push(p.host)
      sets.push('proxy_port = ?'); vals.push(p.port)
      sets.push('proxy_username = ?'); vals.push(p.username || '')
      sets.push('proxy_password = ?'); vals.push(p.password || '')
      sets.push('proxy_use_mihomo = ?'); vals.push(p.useMihomo ? 1 : 0)
      sets.push('proxy_mihomo_node = ?'); vals.push(p.mihomoNodeName || '')
    }

    if (data.fingerprint !== undefined) {
      const f = data.fingerprint
      sets.push('fp_os = ?'); vals.push(f.os)
      sets.push('fp_user_agent = ?'); vals.push(f.userAgent)
      sets.push('fp_screen_w = ?'); vals.push(f.screenWidth)
      sets.push('fp_screen_h = ?'); vals.push(f.screenHeight)
      sets.push('fp_screen_depth = ?'); vals.push(f.screenDepth)
      sets.push('fp_timezone = ?'); vals.push(f.timezone)
      sets.push('fp_locale = ?'); vals.push(f.locale)
      sets.push('fp_languages = ?'); vals.push(JSON.stringify(f.languages))
      sets.push('fp_webgl_vendor = ?'); vals.push(f.webglVendor)
      sets.push('fp_webgl_renderer = ?'); vals.push(f.webglRenderer)
      sets.push('fp_fonts = ?'); vals.push(JSON.stringify(f.fonts))
      sets.push('fp_device_memory = ?'); vals.push(f.deviceMemory)
      sets.push('fp_hardware_conc = ?'); vals.push(f.hardwareConcurrency)
      sets.push('fp_canvas_noise = ?'); vals.push(f.canvasNoise ? 1 : 0)
      sets.push('fp_canvas_noise_level = ?'); vals.push(f.canvasNoiseLevel)
      sets.push('fp_audio_noise = ?'); vals.push(f.audioNoise ? 1 : 0)
      sets.push('fp_audio_noise_level = ?'); vals.push(f.audioNoiseLevel)
      sets.push('fp_webrtc_enabled = ?'); vals.push(f.webRTCEnabled ? 1 : 0)
      sets.push('fp_do_not_track = ?'); vals.push(f.doNotTrack ? 1 : 0)
      sets.push('fp_client_rects_noise = ?'); vals.push(f.clientRectsNoise ? 1 : 0)
    }

    if (data.status !== undefined) { sets.push('status = ?'); vals.push(data.status) }
    if (data.lastActiveWindowBounds !== undefined) {
      sets.push('last_bounds = ?')
      vals.push(JSON.stringify(data.lastActiveWindowBounds))
    }
    if (data.lastUsedAt !== undefined) { sets.push('last_used_at = ?'); vals.push(data.lastUsedAt) }

    if (sets.length === 0) return this.getById(id)!

    sets.push('updated_at = ?')
    vals.push(Date.now())
    vals.push(id)

    this.db
      .prepare(`UPDATE profiles SET ${sets.join(', ')} WHERE id = ?`)
      .run(...vals)

    return this.getById(id)!
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM profiles WHERE id = ?').run(id)
  }

  duplicate(id: string): Profile {
    const orig = this.getById(id)
    if (!orig) throw new Error(`Profile ${id} not found for duplication`)
    return this.create({
      ...orig,
      name: orig.name + ' 副本',
      group: orig.group,
    } as CreateProfileInput)
  }

  updateLastUsed(id: string): void {
    this.db.prepare('UPDATE profiles SET last_used_at = ? WHERE id = ?').run(Date.now(), id)
  }
}
