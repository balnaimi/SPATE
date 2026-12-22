import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8')

describe('English is the default language everywhere', () => {
  it('starts the settings store in English instead of following the system locale', () => {
    const main = read('src/main/index.ts')
    expect(main).toContain("new SettingsStore('en')")
    expect(main).not.toContain('detectLanguage')
    expect(main).not.toContain('app.getLocale')
  })

  it('initializes the renderer translator in English with an English fallback', () => {
    const i18n = read('src/renderer/src/i18n.ts')
    expect(i18n).toContain("lng: 'en'")
    expect(i18n).toContain("fallbackLng: 'en'")
  })

  it('marks the desktop and website documents as English by default', () => {
    expect(read('src/renderer/index.html')).toContain('<html lang="en" dir="ltr">')
    expect(read('site/index.html')).toContain('<html lang="en" dir="ltr" data-theme="system">')
  })
})
