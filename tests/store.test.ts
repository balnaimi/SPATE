import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

vi.mock('electron', () => ({
  app: { getPath: () => join(tmpdir(), 'spate-test-downloads') }
}))

import { SettingsStore } from '../src/main/store'
import { setDataDir } from '../src/main/paths'

let dir = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'spate-store-'))
  setDataDir(dir)
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const settingsFile = (): string => join(dir, 'settings.json')
const backupFile = (): string => settingsFile() + '.bak'

describe('SettingsStore', () => {
  it('starts from defaults when no file exists', () => {
    const s = new SettingsStore('en')
    expect(s.get('maxConcurrentDownloads')).toBe(3)
    expect(s.get('language')).toBe('en')
    expect(s.lastLoad.repaired).toBe(false)
    expect(existsSync(settingsFile())).toBe(false)
  })

  it('persists and reloads values', () => {
    const s = new SettingsStore('en')
    s.set('maxConcurrentDownloads', 9)
    s.set({ downloadDir: '/tmp/target', notifications: false })
    const again = new SettingsStore('en')
    expect(again.get('maxConcurrentDownloads')).toBe(9)
    expect(again.get('downloadDir')).toBe('/tmp/target')
    expect(again.get('notifications')).toBe(false)
  })

  it('writes atomically and leaves no temp file behind', () => {
    const s = new SettingsStore('en')
    s.set('maxTries', 4)
    expect(existsSync(settingsFile())).toBe(true)
    expect(existsSync(settingsFile() + '.tmp')).toBe(false)
    // The file must always be valid JSON, never a partial write.
    expect(() => JSON.parse(readFileSync(settingsFile(), 'utf8'))).not.toThrow()
  })

  it('restricts the settings file to the owner', () => {
    const s = new SettingsStore('en')
    s.ensureSecret()
    expect(statSync(settingsFile()).mode & 0o777).toBe(0o600)
  })

  it('clamps invalid values instead of persisting them', () => {
    const s = new SettingsStore('en')
    s.set({ maxConcurrentDownloads: 0, split: 999, timeout: -3 } as never)
    expect(s.get('maxConcurrentDownloads')).toBe(1)
    expect(s.get('split')).toBe(16)
    expect(s.get('timeout')).toBe(1)
    const again = new SettingsStore('en')
    expect(again.get('maxConcurrentDownloads')).toBe(1)
  })

  it('ignores unknown and prototype-polluting keys', () => {
    const s = new SettingsStore('en')
    s.set(JSON.parse('{"evil":true,"__proto__":{"polluted":true}}'))
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((s.get() as unknown as Record<string, unknown>).evil).toBeUndefined()
  })

  it('recovers from a corrupt file using the backup copy', () => {
    const s = new SettingsStore('en')
    s.set('maxTries', 11)
    s.set('maxTries', 12) // second write creates settings.json.bak
    expect(existsSync(backupFile())).toBe(true)
    writeFileSync(settingsFile(), '{ this is not json')

    const recovered = new SettingsStore('en')
    expect(recovered.lastLoad.repaired).toBe(true)
    expect(recovered.lastLoad.recovered).toBe(true)
    expect(recovered.get('maxTries')).toBe(11)
  })

  it('falls back to defaults when the file is corrupt and has no backup', () => {
    writeFileSync(settingsFile(), 'garbage')
    const s = new SettingsStore('en')
    expect(s.lastLoad.repaired).toBe(true)
    expect(s.lastLoad.recovered).toBe(false)
    expect(s.get('maxConcurrentDownloads')).toBe(3)
  })

  it('repairs a structurally invalid file', () => {
    const s = new SettingsStore('en')
    s.set('maxTries', 5)
    writeFileSync(
      settingsFile(),
      JSON.stringify({ maxTries: 'lots', scheduler: {}, categories: null, language: 'fr' })
    )
    const again = new SettingsStore('en')
    expect(again.get('maxTries')).toBe(5)
    expect(Array.isArray(again.get('scheduler'))).toBe(true)
    expect(Array.isArray(again.get('categories'))).toBe(true)
    expect(again.get('language')).toBe('en')
  })

  it('keeps the secret out of the renderer-facing settings', () => {
    const s = new SettingsStore('en')
    const secret = s.ensureSecret()
    expect(secret).toMatch(/^sp_[0-9a-f]{48}$/)
    expect('rpcSecret' in s.publicSettings()).toBe(false)
    // …and the secret survives a reset.
    s.reset()
    expect(s.get('rpcSecret')).toBe(secret)
  })

  it('does not clear the secret when settings are reset', () => {
    const s = new SettingsStore('en')
    const secret = s.ensureSecret()
    s.set('maxTries', 19)
    s.reset()
    expect(s.get('rpcSecret')).toBe(secret)
    expect(s.get('maxTries')).toBe(5)
  })
})
