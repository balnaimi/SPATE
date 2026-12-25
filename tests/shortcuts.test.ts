import { describe, it, expect } from 'vitest'
import {
  shortcutAction,
  type ShortcutEvent,
  type ShortcutContext
} from '../src/renderer/src/shortcuts'

function event(code: string, overrides: Partial<ShortcutEvent> = {}): ShortcutEvent {
  return {
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    code,
    ...overrides
  }
}

const base: ShortcutContext = { page: 'downloads', engineReady: true, modalOpen: false }

describe('shortcutAction', () => {
  it('opens a new download with Ctrl or Meta + N when the engine is ready', () => {
    expect(shortcutAction(event('KeyN'), base)).toBe('new-download')
    expect(shortcutAction(event('KeyN', { ctrlKey: false, metaKey: true }), base)).toBe(
      'new-download'
    )
    expect(shortcutAction(event('KeyN'), { ...base, engineReady: false })).toBeNull()
  })

  it('focuses search with Ctrl + F on the downloads page only', () => {
    expect(shortcutAction(event('KeyF'), base)).toBe('search')
    expect(shortcutAction(event('KeyF'), { ...base, page: 'settings' })).toBeNull()
  })

  it('opens settings with Ctrl + comma', () => {
    expect(shortcutAction(event('Comma'), { ...base, page: 'settings' })).toBe('settings')
  })

  it('opens the guide with F1 unless a dialog is open', () => {
    const f1 = event('F1', { ctrlKey: false, metaKey: false })
    expect(shortcutAction(f1, base)).toBe('guide')
    expect(shortcutAction(f1, { ...base, page: 'settings' })).toBe('guide')
    expect(shortcutAction(f1, { ...base, modalOpen: true })).toBeNull()
    expect(shortcutAction(event('F1'), base)).toBeNull()
  })

  it('ignores shortcuts in modals, with modifiers, and without Ctrl/Meta', () => {
    expect(shortcutAction(event('KeyN'), { ...base, modalOpen: true })).toBeNull()
    expect(shortcutAction(event('KeyN', { altKey: true }), base)).toBeNull()
    expect(shortcutAction(event('KeyN', { shiftKey: true }), base)).toBeNull()
    expect(shortcutAction(event('KeyN', { ctrlKey: false }), base)).toBeNull()
    expect(shortcutAction(event('KeyN', { repeat: true }), base)).toBeNull()
    expect(shortcutAction(event('KeyX'), base)).toBeNull()
  })
})
