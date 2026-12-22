import { describe, it, expect } from 'vitest'
import { decodeBencode } from '../src/main/bencode'
import { parseTorrent } from '../src/main/torrent'

/** Tiny encoder so the fixtures are real bencode, not hand-written bytes. */
function enc(v: unknown): Buffer {
  if (typeof v === 'number') return Buffer.from(`i${v}e`)
  if (typeof v === 'string') {
    const b = Buffer.from(v, 'utf8')
    return Buffer.concat([Buffer.from(`${b.length}:`), b])
  }
  if (Buffer.isBuffer(v)) return Buffer.concat([Buffer.from(`${v.length}:`), v])
  if (Array.isArray(v)) {
    return Buffer.concat([Buffer.from('l'), ...v.map(enc), Buffer.from('e')])
  }
  const parts = Object.entries(v as Record<string, unknown>).flatMap(([k, val]) => [
    enc(k),
    enc(val)
  ])
  return Buffer.concat([Buffer.from('d'), ...parts, Buffer.from('e')])
}

const singleFile = enc({
  announce: 'http://tracker.example/announce',
  info: { name: 'linuxmint-22.3-xfce-64bit.iso', length: 3_015_704_576, 'piece length': 262144 }
})

const multiFile = enc({
  info: {
    name: 'Series',
    'piece length': 262144,
    files: [
      { length: 100, path: ['e01.mkv'] },
      { length: 200, path: ['subs', 'e02.srt'] }
    ]
  }
})

describe('decodeBencode', () => {
  it('decodes the scalar types', () => {
    expect(decodeBencode(Buffer.from('i42e'))).toBe(42)
    expect(decodeBencode(Buffer.from('4:spam'))).toEqual(Buffer.from('spam'))
    expect(decodeBencode(Buffer.from('le'))).toEqual([])
    expect(decodeBencode(Buffer.from('de'))).toEqual({})
  })

  it('decodes nested structures', () => {
    expect(decodeBencode(enc({ a: [1, 'x'], b: { c: 2 } }))).toEqual({
      a: [1, Buffer.from('x')],
      b: { c: 2 }
    })
  })

  it('rejects malformed input', () => {
    expect(() => decodeBencode(Buffer.from('i42'))).toThrow()
    expect(() => decodeBencode(Buffer.from('5:abc'))).toThrow()
    expect(() => decodeBencode(Buffer.from('le'))).not.toThrow()
    expect(() => decodeBencode(Buffer.from('x'))).toThrow()
    expect(() => decodeBencode(Buffer.from('1:a1:b'))).toThrow()
  })
})

describe('parseTorrent', () => {
  it('reads a single-file torrent', () => {
    const info = parseTorrent(singleFile)
    expect(info.name).toBe('linuxmint-22.3-xfce-64bit.iso')
    expect(info.files).toEqual([{ path: 'linuxmint-22.3-xfce-64bit.iso', length: 3_015_704_576 }])
  })

  it('reads a multi-file torrent with its folder prefix', () => {
    const info = parseTorrent(multiFile)
    expect(info.name).toBe('Series')
    expect(info.files).toEqual([
      { path: 'Series/e01.mkv', length: 100 },
      { path: 'Series/subs/e02.srt', length: 200 }
    ])
  })

  it('refuses a torrent that tries to escape the download folder', () => {
    const evil = enc({
      info: { name: '..', length: 1 }
    })
    expect(() => parseTorrent(evil)).toThrow()

    const evilNested = enc({
      info: { name: 'ok', files: [{ length: 1, path: ['..', '..', 'etc', 'passwd'] }] }
    })
    expect(() => parseTorrent(evilNested)).toThrow()
  })

  it('refuses data that is not a torrent', () => {
    expect(() => parseTorrent(Buffer.from('hello'))).toThrow()
    expect(() => parseTorrent(enc({ announce: 'x' }))).toThrow()
    expect(() => parseTorrent(enc({ info: { length: 1 } }))).toThrow()
  })

  it('ignores unusable entries but keeps the good ones', () => {
    const mixed = enc({
      info: {
        name: 'ok',
        files: [
          { length: 5, path: ['good.bin'] },
          { length: 5, path: ['..', 'bad.bin'] },
          { length: 5 }
        ]
      }
    })
    expect(parseTorrent(mixed).files).toEqual([{ path: 'ok/good.bin', length: 5 }])
  })
})
