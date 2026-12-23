import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import type { Category, Language, Settings } from '../shared/types'
import { getDataDir } from './paths'
import { coerceSettings, publicSettings } from './validate'

export const SETTINGS_VERSION = 2

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'video', dir: 'Video', extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm'] },
  { id: 'audio', dir: 'Audio', extensions: ['mp3', 'flac', 'wav', 'ogg', 'm4a'] },
  { id: 'archive', dir: 'Archive', extensions: ['zip', 'rar', '7z', 'tar', 'gz'] },
  {
    id: 'software',
    dir: 'Software',
    extensions: ['exe', 'msi', 'deb', 'rpm', 'appimage', 'dmg', 'pkg']
  },
  {
    id: 'document',
    dir: 'Documents',
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']
  },
  { id: 'image', dir: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp'] }
]

function defaults(defaultLanguage: Language): Settings {
  return {
    settingsVersion: SETTINGS_VERSION,
    language: defaultLanguage,
    downloadDir: path.join(app.getPath('downloads'), 'SPATE'),
    maxConcurrentDownloads: 3,
    maxConnectionsPerServer: 4,
    split: 4,
    minSplitSize: '5M',
    maxTries: 5,
    retryWait: 3,
    timeout: 60,
    connectTimeout: 60,
    speedLimitDownload: 0,
    speedLimitUpload: 0,
    seedTime: 0,
    seedRatio: 1,
    notifications: true,
    minimizeToTray: false,
    startMinimized: false,
    clipboardWatch: true,
    watchFolder: '',
    watchFolderCategory: '',
    proxy: '',
    proxyUser: '',
    proxyPass: '',
    noProxy: '',
    userAgent: '',
    categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
    scheduler: [],
    rpcPort: 0,
    rpcSecret: ''
  }
}

export interface LoadReport {
  /** The settings file was missing, unreadable, or contained invalid values. */
  repaired: boolean
  /** The settings were restored from the `.bak` copy. */
  recovered: boolean
}

export class SettingsStore {
  readonly file: string
  readonly backupFile: string
  data: Settings
  lastLoad: LoadReport = { repaired: false, recovered: false }

  constructor(defaultLanguage: Language) {
    this.file = path.join(getDataDir(), 'settings.json')
    this.backupFile = this.file + '.bak'
    this.data = this.load(defaultLanguage)
  }

  /** Parse + validate one file; null when missing or unusable. */
  private readFile(file: string, base: Settings): Settings | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      return coerceSettings(base, parsed).settings
    } catch {
      return null
    }
  }

  /** Fall back to the backup copy, then to hard defaults. */
  private restore(base: Settings): Settings {
    const fromBackup = this.readFile(this.backupFile, base)
    if (fromBackup) {
      this.lastLoad = { repaired: true, recovered: true }
      return fromBackup
    }
    this.lastLoad = { repaired: fs.existsSync(this.file), recovered: false }
    return JSON.parse(JSON.stringify(base)) as Settings
  }

  private load(defaultLanguage: Language): Settings {
    const base = defaults(defaultLanguage)
    const data = this.readFile(this.file, base) ?? this.restore(base)
    // Migration v1 -> v2: lower the aggressive old defaults once.
    if ((data.settingsVersion || 1) < 2) {
      data.maxConnectionsPerServer = base.maxConnectionsPerServer
      data.split = base.split
      data.minSplitSize = base.minSplitSize
      data.maxConcurrentDownloads = base.maxConcurrentDownloads
    }
    data.settingsVersion = SETTINGS_VERSION
    return data
  }

  get(): Settings
  get<K extends keyof Settings>(key: K): Settings[K]
  get<K extends keyof Settings>(key?: K): Settings | Settings[K] {
    if (key === undefined) return this.data
    return this.data[key]
  }

  set(patch: Partial<Settings>): Settings
  set<K extends keyof Settings>(key: K, value: Settings[K]): Settings
  set(key: Partial<Settings> | keyof Settings, value?: unknown): Settings {
    const patch =
      typeof key === 'object' && key !== null && !Array.isArray(key)
        ? (key as Partial<Settings>)
        : ({ [String(key)]: value } as Partial<Settings>)
    // Coerce onto the current data so invalid values can never be persisted.
    this.data = coerceSettings(this.data, patch).settings
    this.save()
    return this.data
  }

  /** Settings safe to send to the renderer (no engine secret). */
  publicSettings(): Omit<Settings, 'rpcSecret'> {
    return publicSettings(this.data)
  }

  ensureSecret(): string {
    if (!this.data.rpcSecret) {
      this.data.rpcSecret = 'sp_' + crypto.randomBytes(24).toString('hex')
      this.save()
    }
    return this.data.rpcSecret
  }

  reset(): Settings {
    const { rpcSecret, rpcPort } = this.data
    this.data = JSON.parse(JSON.stringify(defaults(this.data.language || 'en')))
    this.data.rpcSecret = rpcSecret
    this.data.rpcPort = rpcPort
    this.data.settingsVersion = SETTINGS_VERSION
    this.save()
    return this.data
  }

  /**
   * Atomic write: temp file + fsync + rename, keeping the previous good file as
   * `.bak` so a crash mid-write can never destroy the user's settings.
   */
  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const json = JSON.stringify(this.data, null, 2)
      const tmp = this.file + '.tmp'
      const fd = fs.openSync(tmp, 'w', 0o600)
      try {
        fs.writeFileSync(fd, json, 'utf8')
        fs.fsyncSync(fd)
      } finally {
        fs.closeSync(fd)
      }
      try {
        if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.backupFile)
      } catch {
        /* a missing backup must not block the save */
      }
      fs.renameSync(tmp, this.file)
      try {
        fs.chmodSync(this.file, 0o600)
      } catch {
        /* best effort on filesystems without POSIX modes */
      }
    } catch (e) {
      console.error('[settings] save failed:', e instanceof Error ? e.message : e)
    }
  }
}
