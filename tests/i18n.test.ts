import { describe, it, expect } from 'vitest'
import { aria2ErrorKey } from '../src/renderer/src/errors'
import ar from '../src/locales/ar.json'
import en from '../src/locales/en.json'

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

describe('aria2ErrorKey', () => {
  it('maps documented aria2 codes to locale keys', () => {
    expect(aria2ErrorKey(1)).toBe('errors.codes.unknown')
    expect(aria2ErrorKey(9)).toBe('errors.codes.noSpace')
    expect(aria2ErrorKey('19')).toBe('errors.codes.dnsFailed')
    expect(aria2ErrorKey(24)).toBe('errors.codes.authFailed')
    expect(aria2ErrorKey(32)).toBe('errors.codes.checksumFailed')
  })

  it('falls back to the generic message for unknown codes', () => {
    expect(aria2ErrorKey(0)).toBe('errors.generic')
    expect(aria2ErrorKey(31)).toBe('errors.generic')
    expect(aria2ErrorKey(999)).toBe('errors.generic')
    expect(aria2ErrorKey(undefined)).toBe('errors.generic')
    expect(aria2ErrorKey(null)).toBe('errors.generic')
  })

  it('translates the codes users actually hit', () => {
    for (const code of [1, 2, 3, 5, 6, 9, 11, 13, 15, 16, 17, 18, 19, 22, 23, 24, 27, 28, 29, 32]) {
      expect(aria2ErrorKey(code)).not.toBe('errors.generic')
    }
  })
})

describe('application locales', () => {
  const arKeys = leafKeys(ar).sort()
  const enKeys = leafKeys(en).sort()

  it('Arabic and English expose exactly the same keys', () => {
    expect(arKeys).toEqual(enKeys)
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

  it('never leaves an English value identical to an untranslated key', () => {
    for (const [path, value] of leafEntries(en)) {
      expect(value, path).not.toBe(path)
    }
  })
})
