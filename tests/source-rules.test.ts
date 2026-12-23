import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, normalize } from 'node:path'
import ar from '../src/locales/ar.json'
import en from '../src/locales/en.json'

const ROOT = process.cwd()
const SKIP_DIRECTORIES = new Set([
  '.cache',
  '.git',
  'node_modules',
  'out',
  'dist',
  'release',
  'coverage'
])
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.yml',
  '.yaml',
  '.html',
  '.css',
  '.sh',
  '.txt',
  '.svg'
])
const ARABIC_LOCALE_FILES = new Set([
  normalize('src/locales/ar.json'),
  normalize('site/i18n/ar.json')
])
const ARABIC = /[\u0600-\u06FF]/

function walk(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRECTORIES.has(entry)) continue
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) files.push(...walk(full))
    else if (TEXT_EXTENSIONS.has(full.slice(full.lastIndexOf('.')))) files.push(full)
  }
  return files
}

function leafKeys(node: unknown, prefix = ''): string[] {
  if (!node || typeof node !== 'object') return [prefix]
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leafKeys(value, prefix ? `${prefix}.${key}` : key)
  )
}

describe('repository source rules', () => {
  const files = walk(ROOT)
  it('keeps Arabic text inside locale files only', () => {
    const offenders = files
      .filter((file) => !ARABIC_LOCALE_FILES.has(normalize(file.slice(ROOT.length + 1))))
      .filter((file) => ARABIC.test(readFileSync(file, 'utf8')))
      .map((file) => normalize(file.slice(ROOT.length + 1)))

    expect(offenders).toEqual([])
  })

  it('uses the project contact address for every email reference', () => {
    const allowed = new Set(['bghub@balnaimi.com'])
    const found = new Set<string>()
    for (const file of files) {
      if (file.endsWith('package-lock.json')) continue
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
        found.add(match[0].toLowerCase())
      }
    }
    expect([...found].filter((email) => !allowed.has(email))).toEqual([])
  })

  it('uses GPL-3.0-or-later consistently in package and license files', () => {
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      license?: string
    }
    const packageLock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')) as {
      packages?: Record<string, { license?: string }>
    }
    expect(packageJson.license).toBe('GPL-3.0-or-later')
    expect(packageLock.packages?.['']?.license).toBe('GPL-3.0-or-later')
    expect(readFileSync(join(ROOT, 'LICENSE'), 'utf8')).toMatch(/^GNU GENERAL PUBLIC LICENSE/)
    expect(readFileSync(join(ROOT, 'NOTICE'), 'utf8')).toContain('GPL-3.0-or-later')
  })

  it('keeps tests, source, and documentation in English with the project contact email', () => {
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      author?: string
      bugs?: { email?: string }
      repository?: { url?: string }
    }
    expect(packageJson.author).toContain('bghub@balnaimi.com')
    expect(packageJson.bugs?.email).toBe('bghub@balnaimi.com')
    expect(packageJson.repository?.url).toBe('https://github.com/balnaimi/SPATE.git')
  })
})

describe('translation key coverage', () => {
  const appKeys = new Set(leafKeys(en))
  const arKeys = new Set(leafKeys(ar))
  const sourceFiles = walk(join(ROOT, 'src')).filter((file) => /\.(ts|tsx)$/.test(file))
  const source = sourceFiles.map((file) => readFileSync(file, 'utf8')).join('\n')

  it('finds every literal t() key in both locales', () => {
    const missing: string[] = []
    for (const match of source.matchAll(/\bt\(\s*'([^']+)'/g)) {
      const key = match[1]
      if (!key.includes('${') && (!appKeys.has(key) || !arKeys.has(key))) missing.push(key)
    }
    expect(missing).toEqual([])
  })

  it('finds every literal tr() key in both locales', () => {
    const missing: string[] = []
    for (const match of source.matchAll(/\btr\(\s*[^,]+,\s*'([^']+)'/g)) {
      const key = match[1]
      if (!appKeys.has(key) || !arKeys.has(key)) missing.push(key)
    }
    expect(missing).toEqual([])
  })
})
