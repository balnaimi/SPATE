import { describe, expect, it, vi } from 'vitest'
import { applyNetworkOptions, networkEngineArgs, networkGlobalOptions } from '../src/main/network'
import { parseProxyUrl } from '../src/shared/network'
import type { SettingsStore } from '../src/main/store'
import type { Settings } from '../src/shared/types'

function settings(overrides: Partial<Settings> = {}): Settings {
  return {
    downloadDir: '/downloads',
    maxConcurrentDownloads: 3,
    maxConnectionsPerServer: 4,
    split: 4,
    minSplitSize: '5M',
    maxTries: 5,
    retryWait: 3,
    timeout: 60,
    connectTimeout: 60,
    speedLimitDownload: 0,
    speedLimitUpload: 0,
    seedTime: 0,
    seedRatio: 1,
    notifications: true,
    minimizeToTray: false,
    startMinimized: false,
    clipboardWatch: true,
    watchFolder: '',
    watchFolderCategory: '',
    proxy: '',
    proxyUser: '',
    proxyPass: '',
    noProxy: '',
    userAgent: '',
    categories: [],
    scheduler: [],
    rpcPort: 0,
    rpcSecret: '',
    ...overrides
  }
}

describe('parseProxyUrl', () => {
  it('normalises host-only and trailing-slash values', () => {
    expect(parseProxyUrl('')).toEqual({ ok: true, value: '' })
    expect(parseProxyUrl(' 127.0.0.1:8080 ')).toEqual({
      ok: true,
      value: 'http://127.0.0.1:8080'
    })
    expect(parseProxyUrl('http://proxy.example:8080/')).toEqual({
      ok: true,
      value: 'http://proxy.example:8080'
    })
    expect(parseProxyUrl('https://proxy.example:443')).toEqual({
      ok: true,
      value: 'https://proxy.example'
    })
  })

  it('rejects non-HTTP proxies and credentials inside the URL', () => {
    expect(parseProxyUrl('socks5://127.0.0.1:1080')).toEqual({
      ok: false,
      error: 'invalid-proxy'
    })
    expect(parseProxyUrl('not a proxy')).toEqual({ ok: false, error: 'invalid-proxy' })
    expect(parseProxyUrl('http://alice:secret@127.0.0.1:8080')).toEqual({
      ok: false,
      error: 'proxy-credentials'
    })
    expect(parseProxyUrl('http://proxy.example:8080/path')).toEqual({
      ok: false,
      error: 'invalid-proxy'
    })
  })
})

describe('networkEngineArgs', () => {
  it('adds the startup args for a proxy and identity', () => {
    expect(
      networkEngineArgs(
        settings({
          proxy: 'http://127.0.0.1:8080',
          proxyUser: 'alice',
          proxyPass: 'secret',
          noProxy: 'localhost',
          userAgent: 'SPATE test'
        })
      )
    ).toEqual([
      '--all-proxy=http://127.0.0.1:8080',
      '--all-proxy-user=alice',
      '--all-proxy-passwd=secret',
      '--no-proxy=localhost',
      '--user-agent=SPATE test'
    ])
  })

  it('leaves the engine defaults untouched when no proxy is set', () => {
    expect(networkEngineArgs(settings())).toEqual([])
  })
})

describe('networkGlobalOptions', () => {
  it('passes the proxy and identity to aria2', () => {
    expect(
      networkGlobalOptions(
        settings({
          proxy: 'http://127.0.0.1:8080',
          proxyUser: 'alice',
          proxyPass: 'secret',
          noProxy: 'localhost',
          userAgent: 'SPATE test'
        })
      )
    ).toEqual({
      'all-proxy': 'http://127.0.0.1:8080',
      'all-proxy-user': 'alice',
      'all-proxy-passwd': 'secret',
      'no-proxy': 'localhost',
      'user-agent': 'SPATE test'
    })
  })

  it('clears values that were removed', () => {
    expect(networkGlobalOptions(settings())).toEqual({
      'all-proxy': '',
      'all-proxy-user': '',
      'all-proxy-passwd': '',
      'no-proxy': '',
      'user-agent': ''
    })
  })
})

describe('applyNetworkOptions', () => {
  it('is a no-op while the engine is down', async () => {
    const aria2 = { ready: false, request: vi.fn() }
    await applyNetworkOptions(aria2, { get: () => settings() } as unknown as SettingsStore)
    expect(aria2.request).not.toHaveBeenCalled()
  })

  it('uses a custom User-Agent without asking for the engine version', async () => {
    const aria2 = { ready: true, request: vi.fn(async () => 'OK') }
    await applyNetworkOptions(aria2, {
      get: () => settings({ userAgent: 'SPATE test' })
    } as unknown as SettingsStore)
    expect(aria2.request).toHaveBeenCalledTimes(1)
    expect(aria2.request).toHaveBeenCalledWith('aria2.changeGlobalOption', [
      expect.objectContaining({ 'user-agent': 'SPATE test' })
    ])
  })

  it('sends a global option update when the engine is ready', async () => {
    const aria2 = { ready: true, request: vi.fn(async () => 'OK') }
    await applyNetworkOptions(aria2, {
      get: () => settings({ proxy: 'http://127.0.0.1:8080' })
    } as unknown as SettingsStore)
    expect(aria2.request).toHaveBeenCalledWith('aria2.changeGlobalOption', [
      {
        'all-proxy': 'http://127.0.0.1:8080',
        'all-proxy-user': '',
        'all-proxy-passwd': '',
        'no-proxy': '',
        'user-agent': ''
      }
    ])
  })
})
