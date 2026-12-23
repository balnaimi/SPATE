import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  clearLog,
  initLogger,
  log,
  logInfo,
  logPath,
  readLog,
  redactSecrets
} from '../src/main/logger'

let dir = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'spate-log-'))
  initLogger(dir)
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const file = (): string => join(dir, 'spate.log')

describe('logger', () => {
  it('appends scoped, timestamped lines', () => {
    log('aria2', 'engine ready on port 6800')
    log('rpc', 'aria2.tellActive failed: boom')

    const text = readFileSync(file(), 'utf8')
    expect(text).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z \[aria2\] engine ready on port 6800$/m)
    expect(text).toContain('[rpc] aria2.tellActive failed: boom')
  })

  it('records Errors with their stack', () => {
    log('boot', new Error('something broke'))
    const text = readFileSync(file(), 'utf8')
    expect(text).toContain('[boot] Error: something broke')
  })

  it('redacts credentials from logged URLs and options', () => {
    log('rpc', ['https://alice:', 's3cret', '@example.com/file.zip'].join(''))
    log(
      'rpc',
      JSON.stringify({ 'http-passwd': 's3cret', 'private-key': '/home/u/.ssh/id_ed25519' })
    )
    log('aria2', '--ftp-passwd=s3cret')

    const text = readFileSync(file(), 'utf8')
    expect(text).not.toContain('s3cret')
    expect(text).not.toContain('id_ed25519')
    expect(text).toContain('https://***@example.com/file.zip')
    expect(text).toContain('"http-passwd":"[redacted]"')
    expect(text).toContain('--ftp-passwd=[redacted]')
  })

  it('redacts userinfo and secrets without touching ordinary text', () => {
    expect(redactSecrets('download from ftp://u:p@host/a')).toBe('download from ftp://***@host/a')
    expect(redactSecrets('mail bghub@balnaimi.com')).toBe('mail bghub@balnaimi.com')
    expect(
      redactSecrets(
        '--all-proxy=http://user:pass@proxy:8080 --all-proxy-user=alice --all-proxy-passwd=secret'
      )
    ).toBe(
      '--all-proxy=http://***@proxy:8080 --all-proxy-user=[redacted] --all-proxy-passwd=[redacted]'
    )
    expect(redactSecrets('{"all-proxy-user":"alice","all-proxy-passwd":"secret"}')).toBe(
      '{"all-proxy-user":"[redacted]","all-proxy-passwd":"[redacted]"}'
    )
  })

  it('never throws, even for odd input', () => {
    expect(() => log('x', undefined)).not.toThrow()
    expect(() => log('x', { a: 1 })).not.toThrow()
    expect(() => log('x', null)).not.toThrow()
  })

  it('returns the tail and honours the line limit', () => {
    for (let i = 0; i < 50; i++) log('t', `line ${i}`)
    const all = readLog(1000)
    expect(all).toContain('line 49')
    const last = readLog(5).split('\n')
    expect(last).toHaveLength(5)
    expect(last[4]).toContain('line 49')
  })

  it('reports the log path once initialised', () => {
    expect(logPath()).toBe(file())
  })

  it('rotates the file instead of growing without bound', () => {
    // Just over the 1 MiB cap.
    writeFileSync(file(), 'x'.repeat(1024 * 1024 + 10))
    log('aria2', 'after rotation')

    expect(existsSync(file() + '.1')).toBe(true)
    expect(statSync(file()).size).toBeLessThan(1024)
    expect(readFileSync(file(), 'utf8')).toContain('after rotation')
  })

  it('reports the size and the cap so the viewer can show them', () => {
    log('t', 'something')
    const info = logInfo()
    expect(info.path).toBe(file())
    expect(info.size).toBeGreaterThan(0)
    expect(info.limit).toBe(1024 * 1024)
  })

  it('never lets the live file grow past the cap', () => {
    // Write well beyond the limit in small appends, the way the app does.
    for (let i = 0; i < 3000; i++) log('aria2', `x'.repeat(0)${i} ${'y'.repeat(600)}`)
    expect(statSync(file()).size).toBeLessThanOrEqual(1024 * 1024)
    // The previous copy is the only other file, so the total stays bounded.
    expect(statSync(file() + '.1').size).toBeLessThanOrEqual(1024 * 1024)
  })

  it('empties the live log on request', () => {
    log('t', 'first entry')
    expect(clearLog()).toBe(true)
    expect(readLog(10)).not.toContain('first entry')
    expect(logInfo().size).toBeLessThan(200)
  })

  it('keeps the newest lines when the log is large', () => {
    const big = Array.from({ length: 20_000 }, (_, i) => `entry ${i}`).join('\n')
    writeFileSync(file(), big + '\n')
    const tail = readLog(3)
    expect(tail).toContain('entry 19999')
  })
})
