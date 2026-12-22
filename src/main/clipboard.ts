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
          this.last = text
        })
        .catch(() => {})
    }
  }

  start(): void {
    this.timer = setInterval(() => void this.tick(), 1000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private async tick(): Promise<void> {
    if (!this.enabled) return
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
