import fs from 'node:fs'
import path from 'node:path'
import { log } from './logger'
import { getDataDir } from './paths'
import { parseTorrent } from './torrent'
import type { Aria2Manager } from './aria2'
import type { SettingsStore } from './store'

const SCAN_MS = 5000
const MAX_METADATA_BYTES = 10 * 1024 * 1024
const MAX_REMEMBERED = 500
const METADATA_EXT = /\.(torrent|metalink|meta4)$/i
const TORRENT_EXT = /\.torrent$/i

interface WatchState {
  folder: string
  files: Record<string, string>
}

/**
 * Add .torrent/.metalink files dropped into a watched folder. The folder is
 * scanned every few seconds; a file must have the same size and modification
 * time on two consecutive scans so a browser cannot hand us a half-written
 * file. Files are never moved or deleted.
 */
export class WatchFolder {
  private settings: SettingsStore
  private aria2: Aria2Manager
  private timer: ReturnType<typeof setInterval> | null = null
  private scanning = false
  private loaded = false
  private folder = ''
  private processed = new Map<string, string>()
  private pending = new Map<string, string>()

  constructor(settings: SettingsStore, aria2: Aria2Manager) {
    this.settings = settings
    this.aria2 = aria2
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.scan(), SCAN_MS)
    this.timer.unref?.()
    void this.scan()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private stateFile(): string {
    return path.join(getDataDir(), 'watch-folder.json')
  }

  private loadState(folder: string): void {
    this.loaded = true
    this.folder = folder
    this.processed = new Map()
    this.pending.clear()
    try {
      const raw = JSON.parse(fs.readFileSync(this.stateFile(), 'utf8')) as Partial<WatchState>
      if (raw.folder === folder && raw.files && typeof raw.files === 'object') {
        for (const [name, fingerprint] of Object.entries(raw.files)) {
          if (typeof fingerprint === 'string') this.processed.set(name, fingerprint)
        }
      }
    } catch {
      /* missing or unreadable state just means a fresh folder */
    }
    this.saveState()
  }

  private saveState(): void {
    const files: Record<string, string> = {}
    for (const [name, fingerprint] of this.processed) files[name] = fingerprint
    const state: WatchState = { folder: this.folder, files }
    try {
      fs.mkdirSync(getDataDir(), { recursive: true })
      fs.writeFileSync(this.stateFile(), JSON.stringify(state, null, 2) + '\n', {
        mode: 0o600
      })
    } catch {
      /* persistence is best effort */
    }
  }

  private remember(name: string, fingerprint: string): void {
    this.processed.delete(name)
    this.processed.set(name, fingerprint)
    while (this.processed.size > MAX_REMEMBERED) {
      const oldest = this.processed.keys().next().value
      if (oldest === undefined) break
      this.processed.delete(oldest)
    }
    this.saveState()
  }

  private destination(): string {
    const s = this.settings.get()
    const base = s.downloadDir || ''
    const category = (s.categories || []).find((entry) => entry.id === s.watchFolderCategory)
    return category?.dir ? path.join(base, category.dir) : base
  }

  private options(): Record<string, string> {
    const s = this.settings.get()
    return {
      dir: this.destination(),
      'max-connection-per-server': String(s.maxConnectionsPerServer),
      split: String(s.split),
      'min-split-size': s.minSplitSize,
      'max-tries': String(s.maxTries),
      'retry-wait': String(s.retryWait),
      timeout: String(s.timeout),
      'connect-timeout': String(s.connectTimeout),
      'seed-time': String(s.seedTime > 0 ? s.seedTime : 0),
      'seed-ratio': String(Number.isFinite(s.seedRatio) ? s.seedRatio : 1)
    }
  }

  /**
   * Run one scan immediately. Exposed for tests; production uses the interval.
   */
  async scan(): Promise<void> {
    if (this.scanning) return
    this.scanning = true
    try {
      const wanted = String(this.settings.get('watchFolder') || '').trim()
      if (!wanted) {
        this.pending.clear()
        return
      }
      if (!this.loaded || wanted !== this.folder) this.loadState(wanted)
      if (!this.aria2.ready) return

      let entries: fs.Dirent[]
      try {
        entries = fs.readdirSync(wanted, { withFileTypes: true })
      } catch {
        log('watch', `cannot read watch folder ${wanted}`)
        return
      }

      const present = new Set<string>()
      for (const entry of entries) {
        if (!METADATA_EXT.test(entry.name) || !entry.isFile()) continue
        const full = path.join(wanted, entry.name)
        let stat: fs.Stats
        try {
          stat = fs.lstatSync(full)
        } catch {
          continue
        }
        if (!stat.isFile() || stat.isSymbolicLink()) continue
        const fingerprint = `${stat.size}:${stat.mtimeMs}`
        if (this.processed.get(entry.name) === fingerprint) continue
        present.add(entry.name)
        if (this.pending.get(entry.name) !== fingerprint) {
          this.pending.set(entry.name, fingerprint)
          continue
        }
        await this.addFile(entry.name, full, fingerprint, stat.size)
      }

      for (const name of Array.from(this.pending.keys())) {
        if (!present.has(name)) this.pending.delete(name)
      }
    } finally {
      this.scanning = false
    }
  }

  private async addFile(
    name: string,
    fullPath: string,
    fingerprint: string,
    size: number
  ): Promise<void> {
    this.pending.delete(name)
    if (size > MAX_METADATA_BYTES) {
      log('watch', `${name} is too large for a metadata file`)
      this.remember(name, fingerprint)
      return
    }

    let content: string
    try {
      const buffer = fs.readFileSync(fullPath)
      if (TORRENT_EXT.test(name)) parseTorrent(buffer)
      content = buffer.toString('base64')
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      log('watch', `${name} was not added: ${message}`)
      this.remember(name, fingerprint)
      return
    }

    try {
      const options = this.options()
      const result = TORRENT_EXT.test(name)
        ? await this.aria2.request('aria2.addTorrent', [content, [], options])
        : await this.aria2.request('aria2.addMetalink', [content, options])
      log('watch', `added ${name} from the watch folder (gid=${String(result)})`)
      this.remember(name, fingerprint)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      log('watch', `${name} was not added: ${message}`)
      // Do not retry a file that the engine keeps rejecting on every scan.
      this.remember(name, fingerprint)
    }
  }
}
