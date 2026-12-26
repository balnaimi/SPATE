import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8')

describe('desktop-only application shell', () => {
  it('has no narrow/mobile layout breakpoints', () => {
    const css = read('src/renderer/src/styles/global.css')
    expect(css).not.toMatch(/@media[^{]*(?:max|min)-(?:width|inline-size)/i)
    const media = css.match(/@media[^{]+/g) ?? []
    expect(media.every((query) => /prefers-reduced-motion/.test(query))).toBe(true)
  })

  it('does not ship a mobile viewport configuration', () => {
    expect(read('src/renderer/index.html')).not.toMatch(/name=["']viewport["']/i)
  })

  it('enforces a desktop-sized minimum window', () => {
    const main = read('src/main/index.ts')
    expect(main).toMatch(/minWidth:\s*MIN_WIDTH/)
    expect(main).toMatch(/minHeight:\s*MIN_HEIGHT/)
    const width = Number(/const MIN_WIDTH =\s*(\d+)/.exec(main)?.[1])
    const height = Number(/const MIN_HEIGHT =\s*(\d+)/.exec(main)?.[1])
    expect(width).toBeGreaterThanOrEqual(1120)
    expect(height).toBeGreaterThanOrEqual(620)
  })

  it('does not declare mobile build targets or frameworks', () => {
    const builder = read('electron-builder.yml')
    expect(builder).not.toMatch(/\b(android|ios|capacitor|cordova)\b/i)
    const pkg = JSON.parse(read('package.json')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    for (const name of [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {})
    ]) {
      expect(name).not.toMatch(/capacitor|cordova|react-native|expo|ionic/i)
    }
  })
})
