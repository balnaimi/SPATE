import { Tray, Menu, Notification, nativeImage, app } from 'electron'
import fs from 'fs'
import path from 'path'
import type { Language } from '../shared/types'
import { tr } from './locale'
import type { SettingsStore } from './store'
import type { Aria2Like } from './scheduler'

interface TrayContext {
  showWindow: () => void
  aria2: Aria2Like
  settings: SettingsStore
  language: () => Language
}

function iconPath(name: string): string | null {
  const candidates = [
    path.join(__dirname, '..', '..', 'build', name),
    path.join(process.resourcesPath || '', name)
  ]
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c
    } catch {
      /* ignore */
    }
  }
  return null
}

export class TrayController {
  private ctx: TrayContext
  private tray: Tray | null = null

  constructor(ctx: TrayContext) {
    this.ctx = ctx
  }

  create(): boolean {
    const p = iconPath('icon.png')
    if (!p) return false
    // A tray is a nice-to-have: some minimal desktops and headless sessions
    // have no status-notifier host, and that must never stop the app.
    try {
      let img = nativeImage.createFromPath(p)
      if (process.platform === 'linux') img = img.resize({ width: 22, height: 22 })
      this.tray = new Tray(img)
      this.tray.setToolTip('SPATE')
      this.tray.on('click', () => this.ctx.showWindow())
      this.tray.on('double-click', () => this.ctx.showWindow())
      this.rebuildMenu()
      return true
    } catch (e) {
      console.error('[tray] unavailable:', e instanceof Error ? e.message : e)
      this.tray = null
      return false
    }
  }

  /** Whether a status-notifier tray icon was created on this desktop. */
  isAvailable(): boolean {
    return this.tray !== null
  }

  rebuildMenu(): void {
    if (!this.tray) return
    const lang = this.ctx.language()
    const menu = Menu.buildFromTemplate([
      { label: tr(lang, 'tray.open'), click: () => this.ctx.showWindow() },
      { type: 'separator' },
      {
        label: tr(lang, 'tray.pauseAll'),
        click: () => {
          void this.ctx.aria2?.request('aria2.pauseAll', []).catch(() => {})
        }
      },
      {
        label: tr(lang, 'tray.resumeAll'),
        click: () => {
          void this.ctx.aria2?.request('aria2.unpauseAll', []).catch(() => {})
        }
      },
      { type: 'separator' },
      { label: tr(lang, 'tray.quit'), click: () => app.quit() }
    ])
    this.tray.setContextMenu(menu)
  }

  notify(title: string, body: string): void {
    if (!this.ctx.settings.get('notifications')) return
    try {
      if (Notification.isSupported()) {
        const n = new Notification({ title, body, icon: iconPath('icon.png') || undefined })
        n.on('click', () => this.ctx.showWindow())
        n.show()
      }
    } catch (e) {
      console.error('[tray] notification failed:', e instanceof Error ? e.message : e)
    }
  }

  destroy(): void {
    try {
      this.tray?.destroy()
    } catch {
      /* ignore */
    }
    this.tray = null
  }
}
