import { clipboard } from 'electron'
import { EventEmitter } from 'node:events'
import { detectUrl } from './urls'
import type { SettingsStore } from './store'

/**
 * Clipboard monitor: polls the system clipboard and emits `url` when a new
 * downloadable URL is copied (unless paused).
 */
export class ClipboardMonitor extends EventEmitter {
  private settings: SettingsStore
  private timer: ReturnType<typeof setInterval> | null = null
  private last = ''
  private primed = false
  enabled: boolean

  constructor(settings: SettingsStore) {
    super()
    this.settings = settings
    this.enabled = settings.get('clipboardWatch') !== false
  }

  setEnabled(v: boolean): void {
    this.enabled = !!v
    if (!this.enabled) {
      void clipboard
        .readText()
        .then((text) => {
          this.last = (text || '').trim()
          this.primed = true
        })
        .catch(() => {})
    }
  }

  /**
   * Ignore whatever was already on the clipboard when the app started. Only a
   * copy made while SPATE is running should be offered as a new download.
   */
  private async prime(): Promise<void> {
    if (!this.enabled) return
    try {
      this.last = ((await clipboard.readText()) || '').trim()
    } catch {
      /* an unreadable clipboard is treated as empty */
    } finally {
      this.primed = true
    }
  }

  start(): void {
    void this.prime()
    this.timer = setInterval(() => void this.tick(), 1000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private async tick(): Promise<void> {
    if (!this.enabled || !this.primed) return
    let text = ''
    try {
      text = await clipboard.readText()
    } catch {
      /* ignore */
    }
    text = (text || '').trim()
    if (!text || text === this.last) return
    this.last = text
    const url = detectUrl(text)
    if (url) this.emit('url', url)
  }
}
