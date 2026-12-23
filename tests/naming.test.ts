import { describe, it, expect } from 'vitest'
import { isMetadataName, isMetadataTransfer, transferName, uriFileName } from '../src/shared/naming'

describe('uriFileName', () => {
  it('uses the last path segment and ignores the query string', () => {
    expect(uriFileName('https://example.com/files/movie.mkv?token=abc')).toBe('movie.mkv')
  })

  it('decodes percent-encoded names', () => {
    expect(uriFileName('https://example.com/My%20Movie.mkv')).toBe('My Movie.mkv')
  })

  it('extracts the magnet display name', () => {
    expect(uriFileName('magnet:?xt=urn:btih:abc&dn=Ubuntu%20ISO')).toBe('Ubuntu ISO')
    expect(uriFileName('magnet:?xt=urn:btih:abc')).toBeNull()
  })

  it('returns null for a path with no file name', () => {
    expect(uriFileName('https://example.com/')).toBeNull()
    expect(uriFileName('not a url')).toBeNull()
  })
})

describe('transferName', () => {
  it('prefers the torrent name', () => {
    expect(
      transferName({
        gid: 'g1',
        bittorrent: { info: { name: 'Ubuntu ISO' } },
        files: [{ path: '/downloads/ubuntu.iso' }]
      })
    ).toBe('Ubuntu ISO')
  })

  it('falls back to the source URI for queued or failed HTTP transfers', () => {
    expect(
      transferName({
        gid: 'abcdef01',
        files: [{ uris: [{ uri: 'https://example.com/archive.tar.gz' }] }]
      })
    ).toBe('archive.tar.gz')
  })

  it('uses the GID only when no name can be found', () => {
    expect(transferName({ gid: 'abcdef01', files: [] })).toBe('abcdef01')
  })
})

describe('metadata detection', () => {
  it('recognises aria2 metadata markers in paths, names and URIs', () => {
    expect(isMetadataName('[METADATA]release.bin')).toBe(true)
    expect(isMetadataName('file.bin')).toBe(false)
    expect(
      isMetadataTransfer({
        gid: 'g1',
        files: [{ path: '[MEMORY][METADATA]release.bin' }]
      })
    ).toBe(true)
    expect(
      isMetadataTransfer({
        gid: 'g1',
        bittorrent: { info: { name: '[METADATA]release.bin' } }
      })
    ).toBe(true)
    expect(isMetadataTransfer({ gid: 'g1', files: [{ path: '/downloads/release.bin' }] })).toBe(
      false
    )
  })
})
