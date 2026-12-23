import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import ar from '../site/i18n/ar.json'
import en from '../site/i18n/en.json'

function leafKeys(node: unknown, prefix = ''): string[] {
  if (!node || typeof node !== 'object') return [prefix]
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leafKeys(value, prefix ? `${prefix}.${key}` : key)
  )
}

function leafEntries(node: unknown, prefix = ''): Array<[string, string]> {
  if (typeof node === 'string') return [[prefix, node]]
  if (!node || typeof node !== 'object') return []
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leafEntries(value, prefix ? `${prefix}.${key}` : key)
  )
}

function lookup(node: unknown, path: string): unknown {
  let current: unknown = node
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

const html = readFileSync(join(process.cwd(), 'site', 'index.html'), 'utf8')
const dom = new JSDOM(html)
const document = dom.window.document

describe('site translations', () => {
  it('keeps English and Arabic keys in sync', () => {
    expect(leafKeys(ar).sort()).toEqual(leafKeys(en).sort())
  })

  it('has no empty strings', () => {
    for (const [name, locale] of [
      ['ar', ar],
      ['en', en]
    ] as const) {
      for (const [path, value] of leafEntries(locale)) {
        expect(value.trim(), `${name}:${path}`).not.toBe('')
      }
    }
  })

  it('looks up every data-i18n key used in the page', () => {
    const missing: string[] = []
    for (const element of document.querySelectorAll('[data-i18n]')) {
      const key = element.getAttribute('data-i18n') || ''
      if (typeof lookup(en, key) !== 'string' || typeof lookup(ar, key) !== 'string') {
        missing.push(key)
      }
    }
    expect(missing).toEqual([])
  })

  it('looks up every attribute translation key used in the page', () => {
    const attributes = ['data-i18n-aria-label', 'data-i18n-title', 'data-i18n-alt']
    const missing: string[] = []
    for (const attribute of attributes) {
      for (const element of document.querySelectorAll(`[${attribute}]`)) {
        const key = element.getAttribute(attribute) || ''
        if (typeof lookup(en, key) !== 'string' || typeof lookup(ar, key) !== 'string') {
          missing.push(key)
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the English HTML in sync with the English locale', () => {
    const stale: string[] = []
    for (const element of document.querySelectorAll('[data-i18n]')) {
      const key = element.getAttribute('data-i18n') || ''
      const value = lookup(en, key)
      if (typeof value !== 'string') continue
      const rendered = (element.textContent || '').replace(/\s+/g, ' ').trim()
      const expected = value.replace(/\s+/g, ' ').trim()
      if (rendered !== expected) stale.push(`${key}: ${rendered}`)
    }
    expect(stale).toEqual([])
  })

  it('defaults to English and exposes a language switch', () => {
    expect(document.documentElement.getAttribute('lang')).toBe('en')
    expect(document.documentElement.getAttribute('dir')).toBe('ltr')
    expect(document.getElementById('language-toggle')).not.toBeNull()
    expect(document.getElementById('theme-toggle')).not.toBeNull()
  })

  it('exposes a mobile navigation control wired to the site nav', () => {
    const toggle = document.getElementById('nav-toggle')
    const nav = document.getElementById('site-nav')
    expect(toggle).not.toBeNull()
    expect(nav).not.toBeNull()
    expect(toggle?.getAttribute('aria-controls')).toBe('site-nav')
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps the language switch name derived from its visible label', () => {
    const toggle = document.getElementById('language-toggle')
    const label = toggle?.querySelector('[data-i18n="nav.language"]')
    expect(label?.textContent?.trim()).toBeTruthy()
    expect(toggle?.hasAttribute('aria-label')).toBe(false)
  })

  it('makes scrollable command blocks keyboard reachable', () => {
    for (const command of ['cmd-chmod', 'cmd-run', 'cmd-verify']) {
      expect(document.getElementById(command)?.getAttribute('tabindex')).toBe('0')
    }
  })

  it('references image assets that exist', () => {
    const sources = new Set<string>()
    for (const image of document.querySelectorAll('img')) {
      for (const name of [
        'src',
        'data-en-light',
        'data-en-dark',
        'data-ar-light',
        'data-ar-dark'
      ]) {
        const value = image.getAttribute(name)
        if (value && value.startsWith('./')) sources.add(value)
      }
    }
    const missing = [...sources].filter(
      (source) => !existsSync(join(process.cwd(), 'site', source))
    )
    expect(missing).toEqual([])
  })

  it('keeps the site script translation keys present', () => {
    const script = readFileSync(join(process.cwd(), 'site', 'app.js'), 'utf8')
    const keys = [...script.matchAll(/dictionaryString\('([^']+)'\)/g)].map((match) => match[1])
    expect(keys.length).toBeGreaterThan(0)
    for (const key of keys) {
      expect(typeof lookup(en, key), key).toBe('string')
      expect(typeof lookup(ar, key), key).toBe('string')
    }
  })

  it('references the social image from the document head', () => {
    const image = document.querySelector('meta[property="og:image"]')
    expect(image?.getAttribute('content')).toContain('/assets/og.png')
    expect(existsSync(join(process.cwd(), 'site', 'assets', 'og.png'))).toBe(true)
  })

  it('references font assets that exist', () => {
    const css = readFileSync(join(process.cwd(), 'site', 'styles.css'), 'utf8')
    const fonts = [...css.matchAll(/url\('\.\/([^']+)'\)/g)].map((match) => match[1])
    expect(fonts.length).toBeGreaterThan(0)
    for (const font of fonts) {
      expect(existsSync(join(process.cwd(), 'site', font))).toBe(true)
    }
  })
})
