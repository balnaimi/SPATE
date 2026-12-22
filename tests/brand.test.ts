import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import appEn from '../src/locales/en.json'
import siteEn from '../site/i18n/en.json'

const EXPANSION = 'Stable Parallel Accelerated Transfer Engine'
const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8')

describe('SPATE brand name', () => {
  it('documents the acronym expansion in the package, app, and website', () => {
    const pkg = JSON.parse(read('package.json')) as { description: string }
    expect(pkg.description).toContain(EXPANSION)
    expect(appEn.settings.about.description).toContain(EXPANSION)
    expect(siteEn.meta.description).toContain(EXPANSION)
    expect(siteEn.hero.eyebrow).toBe(EXPANSION)
  })

  it('keeps the expansion visible in the README and website metadata', () => {
    const readme = read('README.md')
    const html = read('site/index.html')
    expect(readme).toContain(EXPANSION)
    expect(html).toContain(`content="SPATE (${EXPANSION})`)
    expect(html).toContain(`"alternateName": "${EXPANSION}"`)
    expect(html).toMatch(new RegExp(`data-i18n="hero\\.eyebrow">\\s*${EXPANSION}\\s*</p>`))
  })
})
