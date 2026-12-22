import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createServer, type Server } from 'http'
import { mkdtempSync, existsSync, statSync, rmSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { execFileSync } from 'child_process'
import { Aria2Manager } from '../src/main/aria2'
import { initLogger, readLog } from '../src/main/logger'
import type { SettingsStore } from '../src/main/store'
import type { Settings } from '../src/shared/types'

function findAria2(): string | null {
  const candidates = [process.env.ARIA2C_PATH, join(process.cwd(), 'resources', 'aria2c')].filter(
    Boolean
  ) as string[]
  for (const c of candidates) {
    try {
      if (existsSync(c) && statSync(c).isFile()) return c
    } catch {
      /* ignore */
    }
  }
  try {
    const p = execFileSync('sh', ['-c', 'command -v aria2c || true'], { encoding: 'utf8' }).trim()
    if (p) return p
  } catch {
    /* ignore */
  }
  return null
}

const BIN = findAria2()
const tmp = mkdtempSync(join(tmpdir(), 'spate-engine-'))
// Point the diagnostic logger here before anything starts, so the test can
// assert that the engine's own output is captured.
initLogger(tmp)

function fakeSettings(): SettingsStore {
  return {
    file: join(tmp, 'settings.json'),
    ensureSecret: () => 'test_secret_engine',
    get: (key?: keyof Settings): unknown => {
      if (key === undefined) {
        return {
          downloadDir: join(tmp, 'downloads'),
          maxConcurrentDownloads: 2,
          maxConnectionsPerServer: 8,
          split: 8,
          minSplitSize: '1M',
          seedTime: 0
        }
      }
      if (key === 'rpcPort') return 0
      if (key === 'downloadDir') return join(tmp, 'downloads')
      return undefined
    },
    set: () => ({}) as Settings
  } as unknown as SettingsStore
}

async function waitFor<T>(
  fn: () => Promise<T>,
  pred: (v: T) => boolean,
  timeout: number
): Promise<T> {
  const deadline = Date.now() + timeout
  for (;;) {
    const v = await fn()
    if (pred(v)) return v
    if (Date.now() >= deadline) throw new Error('waitFor timed out')
    await new Promise((r) => setTimeout(r, 250))
  }
}

describe.skipIf(!BIN)('aria2 engine integration (real aria2c)', () => {
  let m: Aria2Manager | null = null
  let server: Server | null = null
  let port = 0
  let fastBuf: Buffer
  let slowBuf: Buffer

  beforeAll(async () => {
    fastBuf = Buffer.alloc(1024 * 1024, 7)
    slowBuf = Buffer.alloc(200 * 1024, 9)
    server = createServer((req, res) => {
      if (req.url === '/fast') {
        res.writeHead(200, {
          'Content-Length': fastBuf.length,
          'Content-Type': 'application/octet-stream'
        })
        res.end(fastBuf)
      } else if (req.url === '/slow') {
        res.writeHead(200, {
          'Content-Length': slowBuf.length,
          'Content-Type': 'application/octet-stream'
        })
        let i = 0
        const timer = setInterval(() => {
          if (i >= slowBuf.length) {
            clearInterval(timer)
            res.end()
            return
          }
          res.write(slowBuf.subarray(i, i + 2048))
          i += 2048
        }, 30)
        res.on('close', () => clearInterval(timer))
      } else {
        res.writeHead(404)
        res.end()
      }
    })
    await new Promise<void>((resolve) =>
      server!.listen(0, '127.0.0.1', () => {
        resolve()
      })
    )
    port = (server.address() as { port: number }).port
    m = new Aria2Manager(fakeSettings())
    await m.start()
  })

  afterAll(async () => {
    try {
      await m?.shutdown()
    } catch {
      /* ignore */
    }
    try {
      server?.close()
    } catch {
      /* ignore */
    }
    rmSync(tmp, { recursive: true, force: true })
  })

  it('reports version and enabled features', async () => {
    const v = (await m!.request('aria2.getVersion', [])) as {
      version?: string
      enabledFeatures?: string[]
    }
    expect(v.version).toBeTruthy()
    expect(v.enabledFeatures).toContain('BitTorrent')
    expect(v.enabledFeatures).toContain('Metalink')
  })

  it('downloads a file to completion (addUri + tellStatus)', async () => {
    const gid = (await m!.request('aria2.addUri', [
      [`http://127.0.0.1:${port}/fast`],
      { dir: join(tmp, 'downloads') }
    ])) as string
    expect(gid).toBeTruthy()
    const status = await waitFor(
      () =>
        m!.request('aria2.tellStatus', [
          gid,
          ['status', 'totalLength', 'completedLength', 'files']
        ]) as Promise<{
          status: string
          completedLength: string
          files: Array<{ path: string }>
        }>,
      (s) => s.status === 'complete',
      30000
    )
    expect(status.status).toBe('complete')
    expect(Number(status.completedLength)).toBe(fastBuf.length)
    const file = status.files[0].path
    expect(existsSync(file)).toBe(true)
    expect(statSync(file).size).toBe(fastBuf.length)
  })

  it('pauses and resumes an in-flight download', async () => {
    const gid = (await m!.request('aria2.addUri', [
      [`http://127.0.0.1:${port}/slow`],
      { dir: join(tmp, 'downloads') }
    ])) as string
    await waitFor(
      () => m!.request('aria2.tellStatus', [gid, ['status']]) as Promise<{ status: string }>,
      (s) => s.status === 'active',
      10000
    )
    await m!.request('aria2.pause', [gid])
    const paused = (await m!.request('aria2.tellStatus', [gid, ['status']])) as { status: string }
    expect(paused.status).toBe('paused')
    await m!.request('aria2.unpause', [gid])
    const done = await waitFor(
      () => m!.request('aria2.tellStatus', [gid, ['status']]) as Promise<{ status: string }>,
      (s) => s.status === 'complete',
      30000
    )
    expect(done.status).toBe('complete')
  })

  it('changes a global option and reports stats', async () => {
    const ok = await m!.request('aria2.changeGlobalOption', [
      { 'max-overall-download-limit': '1024' }
    ])
    expect(ok).toBe('OK')
    const stat = (await m!.request('aria2.getGlobalStat', [])) as Record<string, unknown>
    expect('downloadSpeed' in stat).toBe(true)
  })

  it('removes a completed download from the result list', async () => {
    const gid = (await m!.request('aria2.addUri', [
      [`http://127.0.0.1:${port}/fast`],
      { dir: join(tmp, 'downloads') }
    ])) as string
    await waitFor(
      () => m!.request('aria2.tellStatus', [gid, ['status']]) as Promise<{ status: string }>,
      (s) => s.status === 'complete',
      30000
    )
    await m!.request('aria2.removeDownloadResult', [gid])
    const stopped = (await m!.request('aria2.tellStopped', [0, 100, ['gid']])) as Array<{
      gid: string
    }>
    expect(stopped.find((s) => s.gid === gid)).toBeUndefined()
  })

  it('only drops failed downloads from the session when purged first', async () => {
    // aria2 writes error/unfinished downloads into the session on purpose, and
    // reloads them from --input-file on every start. That is what made a
    // download that can never succeed restart on every launch.
    const gid = (await m!.request('aria2.addUri', [
      [`http://127.0.0.1:${port}/definitely-missing`],
      { dir: join(tmp, 'downloads') }
    ])) as string
    await waitFor(
      () => m!.request('aria2.tellStatus', [gid, ['status']]) as Promise<{ status: string }>,
      (st) => st.status === 'error',
      20000
    )

    const session = join(tmp, 'aria2.session')
    await m!.request('aria2.saveSession', [])
    expect(readFileSync(session, 'utf8')).toContain('definitely-missing')

    // Purging the stopped results before saving is what breaks the loop.
    await m!.request('aria2.purgeDownloadResult', [])
    await m!.request('aria2.saveSession', [])
    expect(readFileSync(session, 'utf8')).not.toContain('definitely-missing')
  })

  it('captures the engine output in the diagnostic log', () => {
    // aria2 writes its console log to stdout; the manager must record it, or
    // the log says nothing about what the downloads actually did.
    const text = readLog(5000)
    expect(text).toMatch(/\[aria2\].*RPC: listening/)
    expect(text).toMatch(/Download complete|download complete/)
  })

  it('saves the session file', async () => {
    expect(await m!.request('aria2.saveSession', [])).toBe('OK')
    expect(existsSync(join(tmp, 'aria2.session'))).toBe(true)
  })
})
