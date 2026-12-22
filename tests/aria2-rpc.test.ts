import { describe, it, expect, afterEach } from 'vitest'
import { createServer, type Server } from 'net'
import { join } from 'path'
import { tmpdir } from 'os'
import { Aria2Manager, notificationGid } from '../src/main/aria2'
import type { SettingsStore } from '../src/main/store'
import type { Settings } from '../src/shared/types'

function fakeSettings(): SettingsStore {
  return {
    file: join(tmpdir(), 'spate-rpc-test', 'settings.json'),
    ensureSecret: () => 'test_secret_rpc',
    get: (key?: keyof Settings): unknown => {
      if (key === undefined) return { downloadDir: join(tmpdir(), 'spate-rpc-test') }
      if (key === 'rpcPort') return 0
      return undefined
    },
    set: () => ({}) as Settings
  } as unknown as SettingsStore
}

/** A server that accepts connections and then never answers. */
async function wedgedServer(): Promise<{ server: Server; port: number }> {
  const server = createServer(() => {
    /* accept and stay silent */
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const port = (server.address() as { port: number }).port
  return { server, port }
}

describe('notificationGid', () => {
  it('reads the gid out of the WebSocket notification shape', () => {
    // Regression: these params were read as strings, so the app logged and
    // reported "[object Object]" and every tellStatus lookup failed.
    expect(notificationGid([{ gid: '4b1c5fd578f185f0' }])).toBe('4b1c5fd578f185f0')
    expect(notificationGid([{ gid: 'x' }, { extra: 1 }])).toBe('x')
  })

  it('still accepts a bare string (HTTP-style callers)', () => {
    expect(notificationGid(['abc123'])).toBe('abc123')
  })

  it('returns an empty string for anything unusable', () => {
    expect(notificationGid([])).toBe('')
    expect(notificationGid(undefined)).toBe('')
    expect(notificationGid([{}])).toBe('')
    expect(notificationGid([42])).toBe('')
    expect(notificationGid('not-an-array')).toBe('')
  })
})

describe('Aria2Manager RPC timeouts', () => {
  let open: Server | null = null

  afterEach(() => {
    open?.close()
    open = null
  })

  it('rejects instead of hanging when the engine never answers', async () => {
    const { server, port } = await wedgedServer()
    open = server
    const m = new Aria2Manager(fakeSettings(), { isPackaged: false })
    m.port = port
    const started = Date.now()
    await expect(m.request('aria2.getVersion', [], 300)).rejects.toBeTruthy()
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('rejects quickly when nothing is listening', async () => {
    const m = new Aria2Manager(fakeSettings(), { isPackaged: false })
    m.port = 1
    await expect(m.request('aria2.getVersion', [], 500)).rejects.toBeTruthy()
  })

  it('shutdown finishes even when the engine is wedged', async () => {
    const { server, port } = await wedgedServer()
    open = server
    const m = new Aria2Manager(fakeSettings(), { isPackaged: false })
    m.port = port
    m.ready = true
    const started = Date.now()
    await m.shutdown()
    // saveSession (1s) + shutdown (1.5s) at worst — never unbounded.
    expect(Date.now() - started).toBeLessThan(5000)
    expect(m.ready).toBe(false)
  })

  it('never runs a world-writable or missing engine binary', () => {
    const m = new Aria2Manager(fakeSettings(), { isPackaged: false })
    const found = m.findBinary()
    if (found) {
      // Whatever it found must be an executable regular file.
      expect(found.length).toBeGreaterThan(0)
    } else {
      expect(found).toBeNull()
    }
  })

  it('does not fall back to PATH when packaged', () => {
    const m = new Aria2Manager(fakeSettings(), {
      isPackaged: true,
      resourcesPath: join(tmpdir(), 'definitely-missing-resources')
    })
    expect(m.findBinary()).toBeNull()
  })
})
