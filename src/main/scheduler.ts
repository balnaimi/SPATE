import type { SchedulerRule } from '../shared/types'
import type { SettingsStore } from './store'

export interface Aria2Like {
  ready: boolean
  request: (method: string, params?: unknown[]) => Promise<unknown>
}

/**
 * Speed-limit scheduler: applies aria2 global speed limits (bytes/sec) based on
 * the current time of day, using the rules stored in settings.
 */
export class SpeedScheduler {
  private settings: SettingsStore
  private aria2: Aria2Like
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(settings: SettingsStore, aria2: Aria2Like) {
    this.settings = settings
    this.aria2 = aria2
  }

  start(): void {
    if (this.timer) return // already running; avoid duplicate intervals on engine restart
    void this.apply()
    this.timer = setInterval(() => void this.apply(), 60000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  toMinutes(hhmm: string): number {
    const [h, m] = String(hhmm || '00:00')
      .split(':')
      .map((x) => parseInt(x, 10) || 0)
    return h * 60 + m
  }

  activeRule(now: Date = new Date()): SchedulerRule | null {
    const rules = this.settings.get('scheduler') || []
    const mins = now.getHours() * 60 + now.getMinutes()
    for (const r of rules) {
      if (!r || r.enabled === false) continue
      const from = this.toMinutes(r.from)
      const to = this.toMinutes(r.to)
      let inRange: boolean
      if (from === to) inRange = true
      else if (from < to) inRange = mins >= from && mins < to
      else inRange = mins >= from || mins < to
      if (inRange) return r
    }
    return null
  }

  async apply(): Promise<void> {
    if (!this.aria2.ready) return
    const rule = this.activeRule()
    const base = this.settings.get()
    const manualDl = (Number(base.speedLimitDownload) || 0) * 1024
    const manualUl = (Number(base.speedLimitUpload) || 0) * 1024
    const dl = rule ? (Number(rule.speedLimitDownload) || 0) * 1024 : manualDl
    const ul = rule ? (Number(rule.speedLimitUpload) || 0) * 1024 : manualUl
    try {
      await this.aria2.request('aria2.changeGlobalOption', [
        {
          'max-concurrent-downloads': String(base.maxConcurrentDownloads || 3),
          'max-overall-download-limit': String(dl),
          'max-overall-upload-limit': String(ul)
        }
      ])
    } catch (e) {
      console.error('[scheduler] apply failed:', e instanceof Error ? e.message : e)
    }
  }
}
