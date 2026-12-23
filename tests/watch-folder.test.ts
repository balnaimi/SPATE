import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setDataDir } from '../src/main/paths'
import { WatchFolder } from '../src/main/watchFolder'
import type { Aria2Manager } from '../src/main/aria2'
import type { SettingsStore } from '../src/main/store'
import type { Settings } from '../src/shared/types'

function enc(value: unknown): Buffer {
  if (typeof value === 'number') return Buffer.from(`i${value}e`)
  if (typeof value === 'string') {
    const buffer = Buffer.from(value, 'utf8')
    return Buffer.concat([Buffer.from(`${buffer.length}:`), buffer])
  }
  if (Buffer.isBuffer(value)) {
    return Buffer.concat([Buffer.from(`${value.length}:`), value])
  }
  if (Array.isArray(value)) {
    return Buffer.concat([Buffer.from('l'), ...value.map(enc), Buffer.from('e')])
  }
  const parts = Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) => [
    enc(key),
    enc(entry)
  ])
  return Buffer.concat([Buffer.from('d'), ...parts, Buffer.from('e')])
}

const torrent = enc({
  announce: 'http://tracker.example/announce',
  info: { name: 'test.bin', length: 3, 'piece length': 16384, pieces: Buffer.alloc(20) }
})
const metalink = Buffer.from('<?xml version="1.0"?><metalink></metalink>')

let dataDir = ''
let watchDir = ''
let settingsState: Settings
let request: ReturnType<typeof vi.fn>
let aria2: Aria2Manager

function makeSettings(state: Settings): SettingsStore {
  return {
    get: (key?: keyof Settings) => (key ? state[key] : state)
  } as unknown as SettingsStore
}

function makeAria2(ready = true): Aria2Manager {
  return { ready, request } as unknown as Aria2Manager
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'spate-watch-data-'))
  watchDir = mkdtempSync(join(tmpdir(), 'spate-watch-'))
  setDataDir(dataDir)
  settingsState = {
    downloadDir: join(dataDir, 'downloads'),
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
    watchFolder: watchDir,
    watchFolderCategory: '',
    proxy: '',
    proxyUser: '',
    proxyPass: '',
    noProxy: '',
    userAgent: '',
    categories: [
      { id: 'video', dir: 'Video', extensions: ['mp4'] },
      { id: 'archive', dir: 'Archive', extensions: ['zip'] }
    ],
    scheduler: [],
    rpcPort: 0,
    rpcSecret: ''
  }
  request = vi.fn(async () => 'watch-gid')
  aria2 = makeAria2()
})

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(watchDir, { recursive: true, force: true })
})

describe('WatchFolder', () => {
  it('waits for a stable file and adds it once', async () => {
    writeFileSync(join(watchDir, 'sample.torrent'), torrent)
    const watcher = new WatchFolder(makeSettings(settingsState), aria2)

    await watcher.scan()
    expect(request).not.toHaveBeenCalled()

    await watcher.scan()
    expect(request).toHaveBeenCalledTimes(1)
    const [method, params] = request.mock.calls[0]
    expect(method).toBe('aria2.addTorrent')
    expect(params[0]).toBe(torrent.toString('base64'))
    expect(params[1]).toEqual([])
    expect(params[2].dir).toBe(join(dataDir, 'downloads'))

    await watcher.scan()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('remembers processed files after a restart', async () => {
    writeFileSync(join(watchDir, 'sample.torrent'), torrent)
    const first = new WatchFolder(makeSettings(settingsState), aria2)
    await first.scan()
    await first.scan()
    expect(request).toHaveBeenCalledTimes(1)

    const second = new WatchFolder(makeSettings(settingsState), aria2)
    await second.scan()
    await second.scan()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('adds a modified file again and uses the chosen category', async () => {
    settingsState.watchFolderCategory = 'archive'
    writeFileSync(join(watchDir, 'sample.torrent'), torrent)
    const watcher = new WatchFolder(makeSettings(settingsState), aria2)
    await watcher.scan()
    await watcher.scan()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][1][2].dir).toBe(join(dataDir, 'downloads', 'Archive'))

    writeFileSync(join(watchDir, 'sample.torrent'), enc({ info: { name: 'other.bin', length: 9 } }))
    const future = new Date(Date.now() + 5000)
    utimesSync(join(watchDir, 'sample.torrent'), future, future)
    await watcher.scan()
    await watcher.scan()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('adds metalink files through aria2', async () => {
    writeFileSync(join(watchDir, 'sample.meta4'), metalink)
    const watcher = new WatchFolder(makeSettings(settingsState), aria2)
    await watcher.scan()
    await watcher.scan()

    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toBe('aria2.addMetalink')
    expect(request.mock.calls[0][1][0]).toBe(metalink.toString('base64'))
  })

  it('does nothing until the engine is ready', async () => {
    writeFileSync(join(watchDir, 'sample.torrent'), torrent)
    aria2 = makeAria2(false)
    const watcher = new WatchFolder(makeSettings(settingsState), aria2)
    await watcher.scan()
    await watcher.scan()
    expect(request).not.toHaveBeenCalled()

    aria2.ready = true
    await watcher.scan()
    await watcher.scan()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('ignores invalid torrents without retrying them every scan', async () => {
    writeFileSync(join(watchDir, 'broken.torrent'), Buffer.from('not a torrent'))
    const watcher = new WatchFolder(makeSettings(settingsState), aria2)
    await watcher.scan()
    await watcher.scan()
    await watcher.scan()
    expect(request).not.toHaveBeenCalled()
  })
})
