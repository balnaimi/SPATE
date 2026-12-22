import { describe, it, expect } from 'vitest'
import { tr } from '../src/main/locale'
import ar from '../src/locales/ar.json'
import en from '../src/locales/en.json'

describe('main-process translation lookup', () => {
  it('reads nested keys from the selected locale', () => {
    expect(tr('en', 'tray.open')).toBe(en.tray.open)
    expect(tr('ar', 'tray.open')).toBe(ar.tray.open)
  })

  it('returns a different Arabic string from the English base', () => {
    expect(tr('ar', 'tray.open')).not.toBe(tr('en', 'tray.open'))
  })

  it('falls back to the key itself for unknown keys', () => {
    expect(tr('en', 'missing.key')).toBe('missing.key')
    expect(tr('ar', 'missing.key')).toBe('missing.key')
  })

  it('never blanks out a tray label', () => {
    for (const key of ['tray.open', 'tray.pauseAll', 'tray.resumeAll', 'tray.quit']) {
      expect(tr('en', key)).not.toBe(key)
      expect(tr('ar', key)).not.toBe(key)
    }
  })
})
