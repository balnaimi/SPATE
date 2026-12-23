import { describe, it, expect } from 'vitest'
import {
  ALLOWED_DOWNLOAD_OPTIONS,
  ALLOWED_GLOBAL_OPTIONS,
  WRITABLE_SETTINGS_KEYS,
  classifyDownloadFile,
  coerceSettings,
  filterAllowedOptions,
  isAllowedProbeUrl,
  isBlockedHostname,
  isPathInside,
  isPrivateAddress,
  isPrivateIPv4,
  isPrivateIPv6,
  publicSettings,
  resolveInsideRoots,
  resolveRelativeInsideRoots,
  safeFileName,
  sanitizeRpcParams
} from '../src/main/validate'
import type { Settings } from '../src/shared/types'

function baseSettings(): Settings {
  return {
    settingsVersion: 2,
    language: 'en',
    downloadDir: '/home/u/Downloads/SPATE',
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
    categories: [{ id: 'video', dir: 'Video', extensions: ['mp4'] }],
    scheduler: [],
    rpcPort: 0,
    rpcSecret: 'secret'
  }
}

describe('isPathInside', () => {
  it('accepts the directory itself and nested paths', () => {
    expect(isPathInside('/a/b', '/a/b')).toBe(true)
    expect(isPathInside('/a/b/c.txt', '/a/b')).toBe(true)
  })

  it('rejects parents, siblings and prefix tricks', () => {
    expect(isPathInside('/a', '/a/b')).toBe(false)
    expect(isPathInside('/a/bb/c', '/a/b')).toBe(false)
    expect(isPathInside('/etc/passwd', '/a/b')).toBe(false)
    expect(isPathInside('/a/b/../c', '/a/b')).toBe(false)
  })
})

describe('safeFileName', () => {
  it('accepts plain names', () => {
    expect(safeFileName('file.zip')).toBe('file.zip')
  })

  it('rejects separators, traversal and empty input', () => {
    expect(safeFileName('a/b')).toBeNull()
    expect(safeFileName('..')).toBeNull()
    expect(safeFileName('.')).toBeNull()
    expect(safeFileName('')).toBeNull()
    expect(safeFileName('a\u0000b')).toBeNull()
    expect(safeFileName(null)).toBeNull()
    expect(safeFileName(42)).toBeNull()
  })
})

describe('resolveInsideRoots', () => {
  const roots = ['/home/u/Downloads/SPATE', '/home/u/other']

  it('resolves inside a known root', () => {
    expect(resolveInsideRoots('/home/u/other', 'a.bin', roots)).toBe('/home/u/other/a.bin')
  })

  it('refuses directories outside the known roots', () => {
    expect(resolveInsideRoots('/home/u/.ssh', 'authorized_keys', roots)).toBeNull()
    expect(resolveInsideRoots('/etc', 'passwd', roots)).toBeNull()
  })

  it('refuses relative dirs and traversal in the name', () => {
    expect(resolveInsideRoots('relative/dir', 'a.bin', roots)).toBeNull()
    expect(resolveInsideRoots('/home/u/other', '../secret', roots)).toBeNull()
  })
})

describe('classifyDownloadFile', () => {
  it('reports a missing file', () => {
    expect(classifyDownloadFile(false, 0, false, 0)).toBe('missing')
    expect(classifyDownloadFile(false, 0, false, 1_000)).toBe('missing')
  })

  it('uses the known size when there is one (torrents)', () => {
    expect(classifyDownloadFile(true, 1_000, false, 1_000)).toBe('complete')
    expect(classifyDownloadFile(true, 1_001, false, 1_000)).toBe('complete')
    expect(classifyDownloadFile(true, 400, true, 1_000)).toBe('partial')
  })

  it('flags a too-small file with no control file as stalled, not resumable', () => {
    // aria2 refuses this with error 13 instead of resuming it, which is exactly
    // what made the app promise a resume that could never happen.
    expect(classifyDownloadFile(true, 400, false, 1_000)).toBe('stalled')
    expect(classifyDownloadFile(false, 0, true, 1_000)).toBe('partial')
  })

  it('falls back to the control file when the size is unknown (plain URLs)', () => {
    expect(classifyDownloadFile(true, 123, false, 0)).toBe('complete')
    expect(classifyDownloadFile(true, 123, true, 0)).toBe('partial')
    expect(classifyDownloadFile(false, 0, true, 0)).toBe('partial')
  })

  it('prefers a finished file over a leftover control file', () => {
    expect(classifyDownloadFile(true, 1_000, true, 1_000)).toBe('complete')
  })
})

describe('resolveRelativeInsideRoots', () => {
  const roots = ['/home/u/Downloads']

  it('resolves nested torrent entries inside a root', () => {
    expect(resolveRelativeInsideRoots('/home/u/Downloads', 'Series/e01.mkv', roots)).toBe(
      '/home/u/Downloads/Series/e01.mkv'
    )
  })

  it('refuses traversal, absolute paths and foreign roots', () => {
    for (const bad of ['../secret', 'a/../../b', '/etc/passwd', '', 'a//b', 'a\\b']) {
      expect(resolveRelativeInsideRoots('/home/u/Downloads', bad, roots)).toBeNull()
    }
    expect(resolveRelativeInsideRoots('/etc', 'passwd', roots)).toBeNull()
    expect(resolveRelativeInsideRoots('relative', 'a', roots)).toBeNull()
  })
})

describe('filterAllowedOptions', () => {
  it('keeps allowlisted keys and stringifies values', () => {
    expect(filterAllowedOptions({ dir: '/tmp', split: 4 }, ALLOWED_DOWNLOAD_OPTIONS)).toEqual({
      dir: '/tmp',
      split: '4'
    })
  })

  it('rejects dangerous aria2 options', () => {
    for (const bad of [
      { out: 'authorized_keys' },
      { 'allow-overwrite': 'true' },
      { 'save-session': '/etc/x' },
      { 'on-download-complete': 'sh -c id' },
      { 'user-agent': 'x' },
      { 'input-file': '/etc/passwd' },
      { 'conf-path': '/tmp/x' }
    ]) {
      expect(filterAllowedOptions(bad, ALLOWED_DOWNLOAD_OPTIONS)).toBeNull()
    }
  })

  it('rejects structured values and non-objects', () => {
    expect(filterAllowedOptions({ dir: { nested: true } }, ALLOWED_DOWNLOAD_OPTIONS)).toBeNull()
    expect(filterAllowedOptions('nope', ALLOWED_DOWNLOAD_OPTIONS)).toBeNull()
    expect(filterAllowedOptions([], ALLOWED_DOWNLOAD_OPTIONS)).toBeNull()
    expect(filterAllowedOptions(undefined, ALLOWED_DOWNLOAD_OPTIONS)).toEqual({})
  })

  it('only allows the three true global options', () => {
    expect(
      filterAllowedOptions(
        { 'max-concurrent-downloads': 5, 'max-overall-download-limit': 1024 },
        ALLOWED_GLOBAL_OPTIONS
      )
    ).toEqual({ 'max-concurrent-downloads': '5', 'max-overall-download-limit': '1024' })
    // split / max-connection-per-server are per-download, not global.
    expect(filterAllowedOptions({ split: 8 }, ALLOWED_GLOBAL_OPTIONS)).toBeNull()
  })
})

describe('coerceSettings', () => {
  it('normalises valid proxy settings and clears invalid ones', () => {
    const ok = coerceSettings(baseSettings(), {
      proxy: 'http://127.0.0.1:8080/',
      userAgent: '  SPATE test  ',
      noProxy: '  localhost,127.0.0.1  '
    })
    expect(ok.settings.proxy).toBe('http://127.0.0.1:8080')
    expect(ok.settings.userAgent).toBe('SPATE test')
    expect(ok.settings.noProxy).toBe('localhost,127.0.0.1')

    const invalid = coerceSettings(baseSettings(), {
      proxy: 'socks5://127.0.0.1:1080',
      userAgent: 'first\nsecond'
    })
    expect(invalid.settings.proxy).toBe('')
    expect(invalid.settings.userAgent).toBe('')
    expect(invalid.repaired).toBe(true)
  })

  it('keeps a fractional seed ratio and clamps it', () => {
    const rounded = coerceSettings(baseSettings(), { seedRatio: 1.256 })
    expect(rounded.settings.seedRatio).toBe(1.26)
    expect(rounded.repaired).toBe(true)

    const clamped = coerceSettings(baseSettings(), { seedRatio: 500 })
    expect(clamped.settings.seedRatio).toBe(100)
    expect(clamped.repaired).toBe(true)
  })

  it('only accepts an absolute watch folder and a known category', () => {
    const validPath = '/home/u/SpateWatch'
    const valid = coerceSettings(baseSettings(), {
      watchFolder: validPath,
      watchFolderCategory: 'video'
    })
    expect(valid.settings.watchFolder).toBe(validPath)
    expect(valid.settings.watchFolderCategory).toBe('video')
    expect(valid.repaired).toBe(false)

    const relative = coerceSettings(baseSettings(), { watchFolder: 'relative/folder' })
    expect(relative.settings.watchFolder).toBe('')
    expect(relative.repaired).toBe(true)

    const unknown = coerceSettings(baseSettings(), { watchFolderCategory: 'missing' })
    expect(unknown.settings.watchFolderCategory).toBe('')
    expect(unknown.repaired).toBe(true)
  })

  it('keeps valid values', () => {
    const { settings, repaired } = coerceSettings(baseSettings(), {
      maxConcurrentDownloads: 8,
      minSplitSize: '10M',
      language: 'ar'
    })
    expect(repaired).toBe(false)
    expect(settings.maxConcurrentDownloads).toBe(8)
    expect(settings.minSplitSize).toBe('10M')
    expect(settings.language).toBe('ar')
  })

  it('drops unknown keys and prototype pollution', () => {
    const raw = JSON.parse('{"__proto__":{"polluted":true},"evil":1,"maxTries":7}')
    const { settings } = coerceSettings(baseSettings(), raw)
    expect(settings.maxTries).toBe(7)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((settings as unknown as Record<string, unknown>).evil).toBeUndefined()
  })

  it('clamps out-of-range numbers and flags repairs', () => {
    const { settings, repaired } = coerceSettings(baseSettings(), {
      maxConcurrentDownloads: 0,
      split: 999,
      timeout: -5
    })
    expect(repaired).toBe(true)
    expect(settings.maxConcurrentDownloads).toBe(1)
    expect(settings.split).toBe(16)
    expect(settings.timeout).toBe(1)
  })

  it('falls back on wrong types and malformed arrays', () => {
    const { settings, repaired } = coerceSettings(baseSettings(), {
      notifications: 'yes',
      scheduler: {},
      categories: null,
      minSplitSize: 'nonsense',
      language: 'fr'
    })
    expect(repaired).toBe(true)
    expect(settings.notifications).toBe(true)
    expect(settings.scheduler).toEqual([])
    expect(settings.categories).toHaveLength(1)
    expect(settings.minSplitSize).toBe('5M')
    expect(settings.language).toBe('en')
  })

  it('sanitises scheduler rules', () => {
    const { settings } = coerceSettings(baseSettings(), {
      scheduler: [
        { id: 'a', enabled: true, from: '01:00', to: '05:30', speedLimitDownload: 100 },
        { id: 'b', from: '99:99', to: '05:30' }
      ]
    })
    expect(settings.scheduler).toHaveLength(1)
    expect(settings.scheduler[0]).toEqual({
      id: 'a',
      enabled: true,
      from: '01:00',
      to: '05:30',
      speedLimitDownload: 100,
      speedLimitUpload: 0
    })
  })

  it('never exposes the engine secret to the renderer', () => {
    const pub = publicSettings(baseSettings())
    expect('rpcSecret' in pub).toBe(false)
    expect(pub.downloadDir).toBe('/home/u/Downloads/SPATE')
  })

  it('does not accept engine-owned keys from the renderer', () => {
    expect(WRITABLE_SETTINGS_KEYS.has('rpcSecret')).toBe(false)
    expect(WRITABLE_SETTINGS_KEYS.has('rpcPort')).toBe(false)
    expect(WRITABLE_SETTINGS_KEYS.has('downloadDir')).toBe(true)
    expect(WRITABLE_SETTINGS_KEYS.has('categories')).toBe(true)
  })

  it('rejects category folders that escape the download directory', () => {
    const { settings, repaired } = coerceSettings(baseSettings(), {
      categories: [
        { id: 'video', dir: '../Escaped', extensions: ['mp4'] },
        { id: 'audio', dir: 'Audio', extensions: ['mp3'] }
      ]
    })
    expect(repaired).toBe(true)
    expect(settings.categories).toEqual([{ id: 'audio', dir: 'Audio', extensions: ['mp3'] }])
  })

  it('trims category folder names before storing them', () => {
    const { settings } = coerceSettings(baseSettings(), {
      categories: [{ id: 'video', dir: '  Movies  ', extensions: ['mp4'] }]
    })
    expect(settings.categories).toEqual([{ id: 'video', dir: 'Movies', extensions: ['mp4'] }])
  })
})

describe('sanitizeRpcParams', () => {
  it('keeps the keys list of the tell* calls intact', () => {
    // Regression: mapping every non-primitive to undefined turned the field
    // list into null, aria2 rejected the call and the list stayed empty.
    const keys = ['gid', 'status', 'totalLength', 'files']
    expect(sanitizeRpcParams('aria2.tellActive', [keys])).toEqual([keys])
    expect(sanitizeRpcParams('aria2.tellWaiting', [0, 500, keys])).toEqual([0, 500, keys])
    expect(sanitizeRpcParams('aria2.tellStopped', [0, 500, ['gid']])).toEqual([0, 500, ['gid']])
    expect(sanitizeRpcParams('aria2.tellStatus', ['gid', ['files', 'bittorrent']])).toEqual([
      'gid',
      ['files', 'bittorrent']
    ])
  })

  it('passes through the plain control calls the renderer makes', () => {
    expect(sanitizeRpcParams('aria2.pause', ['gid1'])).toEqual(['gid1'])
    expect(sanitizeRpcParams('aria2.unpause', ['gid1'])).toEqual(['gid1'])
    expect(sanitizeRpcParams('aria2.getUris', ['gid1'])).toEqual(['gid1'])
    expect(sanitizeRpcParams('aria2.getOption', ['gid1'])).toEqual(['gid1'])
    expect(sanitizeRpcParams('aria2.getGlobalStat', [])).toEqual([])
    expect(sanitizeRpcParams('aria2.purgeDownloadResult', [])).toEqual([])
  })

  it('drops structured values that are not a field list', () => {
    expect(sanitizeRpcParams('aria2.tellStatus', [{ evil: true }])).toEqual([undefined])
    expect(sanitizeRpcParams('aria2.tellStatus', [[{ nested: 1 }]])).toEqual([undefined])
    expect(sanitizeRpcParams('aria2.tellStatus', [null])).toEqual([undefined])
  })

  it('allows per-download authentication options', () => {
    expect(
      sanitizeRpcParams('aria2.addUri', [
        ['sftp://example.com/file.bin'],
        {
          'http-user': 'alice',
          'http-passwd': 's3cret',
          'ftp-user': 'alice',
          'ftp-passwd': 's3cret',
          'private-key': '/home/u/.ssh/id_ed25519'
        }
      ])
    ).toEqual([
      ['sftp://example.com/file.bin'],
      {
        'http-user': 'alice',
        'http-passwd': 's3cret',
        'ftp-user': 'alice',
        'ftp-passwd': 's3cret',
        'private-key': '/home/u/.ssh/id_ed25519'
      }
    ])
  })

  it('allows only file selection changes on an existing download', () => {
    expect(sanitizeRpcParams('aria2.changeOption', ['gid', { 'select-file': '1,3-5' }])).toEqual([
      'gid',
      { 'select-file': '1,3-5' }
    ])
    expect(() => sanitizeRpcParams('aria2.changeOption', ['gid', { dir: '/tmp' }])).toThrow()
    expect(() => sanitizeRpcParams('aria2.changeOption', ['gid', { 'seed-time': '10' }])).toThrow()
  })

  it('filters download options and refuses the dangerous ones', () => {
    expect(sanitizeRpcParams('aria2.addUri', [['https://x/f'], { dir: '/tmp', split: 4 }])).toEqual(
      [['https://x/f'], { dir: '/tmp', split: '4' }]
    )
    expect(() =>
      sanitizeRpcParams('aria2.addUri', [['https://x/f'], { 'allow-overwrite': 'true' }])
    ).toThrow()
    expect(() =>
      sanitizeRpcParams('aria2.addUri', [['https://x/f'], { out: 'authorized_keys' }])
    ).toThrow()
    expect(() => sanitizeRpcParams('aria2.addUri', ['not-an-array', {}])).toThrow()
  })

  it('only allows the true global options to change live', () => {
    expect(
      sanitizeRpcParams('aria2.changeGlobalOption', [{ 'max-concurrent-downloads': 3 }])
    ).toEqual([{ 'max-concurrent-downloads': '3' }])
    expect(() => sanitizeRpcParams('aria2.changeGlobalOption', [{ split: 8 }])).toThrow()
  })
})

describe('SSRF guards', () => {
  it('classifies private IPv4 ranges', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1'
    ]) {
      expect(isPrivateIPv4(ip)).toBe(true)
    }
    expect(isPrivateIPv4('8.8.8.8')).toBe(false)
    expect(isPrivateIPv4('1.1.1.1')).toBe(false)
  })

  it('classifies private IPv6 ranges', () => {
    for (const ip of ['::1', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1']) {
      expect(isPrivateIPv6(ip)).toBe(true)
    }
    expect(isPrivateIPv6('2606:4700::1111')).toBe(false)
  })

  it('treats unparseable addresses as private', () => {
    expect(isPrivateAddress('not-an-ip')).toBe(true)
    expect(isPrivateAddress('127.0.0.1')).toBe(true)
    expect(isPrivateAddress('8.8.8.8')).toBe(false)
  })

  it('blocks internal hostnames', () => {
    for (const host of ['localhost', 'LOCALHOST', 'foo.local', 'svc.internal', 'x.home.arpa', '']) {
      expect(isBlockedHostname(host)).toBe(true)
    }
    expect(isBlockedHostname('example.com')).toBe(false)
  })

  it('only allows public http(s) probe targets', () => {
    expect(isAllowedProbeUrl('https://example.com/a.bin')).not.toBeNull()
    expect(isAllowedProbeUrl('http://8.8.8.8/x')).not.toBeNull()
    for (const bad of [
      'http://127.0.0.1:6800/jsonrpc',
      'http://localhost/x',
      'http://169.254.169.254/latest/meta-data/',
      'http://192.168.0.1/',
      'file:///etc/passwd',
      'ftp://example.com/x',
      'not a url'
    ]) {
      expect(isAllowedProbeUrl(bad)).toBeNull()
    }
  })
})
