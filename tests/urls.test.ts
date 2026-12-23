import { describe, it, expect } from 'vitest'
import { detectUrl, extractUrls } from '../src/main/urls'

describe('detectUrl', () => {
  it('detects http(s) URLs', () => {
    expect(detectUrl('http://example.com/file.bin')).toBe('http://example.com/file.bin')
    expect(detectUrl('https://example.com/a')).toBe('https://example.com/a')
  })

  it('detects magnet links', () => {
    expect(detectUrl('magnet:?xt=urn:btih:abc')).toBe('magnet:?xt=urn:btih:abc')
  })

  it('detects a URL anywhere in text', () => {
    expect(detectUrl('check https://example.com/a now')).toBe('https://example.com/a')
  })

  it('returns null when there is no URL', () => {
    expect(detectUrl('hello world')).toBeNull()
    expect(detectUrl(null)).toBeNull()
  })
})

describe('extractUrls', () => {
  it('extracts one URL per line', () => {
    expect(extractUrls('http://a.com\nhello\nftp://b.com')).toEqual(['http://a.com', 'ftp://b.com'])
  })

  it('finds a URL surrounded by prose in the Add dialog', () => {
    expect(extractUrls('Download this: https://example.com/file.zip now')).toEqual([
      'https://example.com/file.zip'
    ])
    expect(extractUrls('copy this magnet:?xt=urn:btih:abc&dn=test.bin')).toEqual([
      'magnet:?xt=urn:btih:abc&dn=test.bin'
    ])
  })
})
