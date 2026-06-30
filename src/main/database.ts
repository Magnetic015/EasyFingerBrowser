import Database from 'better-sqlite3'
import path from 'path'

const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS profiles (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL DEFAULT '',
  group_name    TEXT NOT NULL DEFAULT '默认',
  proxy_type    TEXT NOT NULL DEFAULT 'direct' CHECK(proxy_type IN ('direct','http','socks5')),
  proxy_host    TEXT NOT NULL DEFAULT '',
  proxy_port    INTEGER NOT NULL DEFAULT 0,
  proxy_username TEXT NOT NULL DEFAULT '',
  proxy_password TEXT NOT NULL DEFAULT '',
  proxy_use_mihomo INTEGER NOT NULL DEFAULT 0,
  proxy_mihomo_node TEXT NOT NULL DEFAULT '',
  fp_os            TEXT NOT NULL DEFAULT 'windows',
  fp_user_agent    TEXT NOT NULL DEFAULT '',
  fp_screen_w      INTEGER NOT NULL DEFAULT 1920,
  fp_screen_h      INTEGER NOT NULL DEFAULT 1080,
  fp_screen_depth  INTEGER NOT NULL DEFAULT 24,
  fp_timezone      TEXT NOT NULL DEFAULT 'UTC',
  fp_locale        TEXT NOT NULL DEFAULT 'en-US',
  fp_languages     TEXT NOT NULL DEFAULT '["en-US","en"]',
  fp_webgl_vendor  TEXT NOT NULL DEFAULT '',
  fp_webgl_renderer TEXT NOT NULL DEFAULT '',
  fp_fonts         TEXT NOT NULL DEFAULT '[]',
  fp_device_memory INTEGER NOT NULL DEFAULT 8,
  fp_hardware_conc INTEGER NOT NULL DEFAULT 8,
  fp_canvas_noise      INTEGER NOT NULL DEFAULT 1,
  fp_canvas_noise_level REAL NOT NULL DEFAULT 0.05,
  fp_audio_noise       INTEGER NOT NULL DEFAULT 1,
  fp_audio_noise_level REAL NOT NULL DEFAULT 0.0001,
  fp_webrtc_enabled    INTEGER NOT NULL DEFAULT 0,
  fp_do_not_track      INTEGER NOT NULL DEFAULT 0,
  fp_client_rects_noise INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'idle',
  last_bounds  TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  last_used_at INTEGER
)
`

export function initDatabase(userDataPath: string): Database.Database {
  const dbPath = path.join(userDataPath, 'profiles.db')
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.exec(CREATE_TABLE_SQL)
  return db
}

export function closeDatabase(db: Database.Database): void {
  db.close()
}
