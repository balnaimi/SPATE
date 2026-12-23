// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act, cleanup } from '@testing-library/react'
import { useDownloads } from '../src/renderer/src/downloads'
import type { Api } from '../src/preload/index'

type RpcResult = unknown | Error
let results: Record<string, RpcResult> = {}
let calls: Array<{ method: string; params: unknown[] }> = []
let api: Api

function makeApi(): Api {
  const rpcCall = vi.fn(async (method: string, params: unknown[] = []): Promise<unknown> => {
    calls.push({ method, params })
    const canned = results[method]
    if (canned instanceof Error) throw canned
    if (canned !== undefined) return canned
    if (method === 'aria2.getGlobalStat') {
      return {
        downloadSpeed: '0',
        uploadSpeed: '0',
        numActive: '0',
        numWaiting: '0',
        numStopped: '0'
      }
    }
    if (
      method === 'aria2.tellActive' ||
      method === 'aria2.tellWaiting' ||
      method === 'aria2.tellStopped'
    ) {
      return []
    }
    return 'OK'
  })
  return {
    rpc: { call: rpcCall, addTorrent: vi.fn(), addMetalink: vi.fn() },
    shell: {
      openPath: vi.fn(async () => ({ ok: true })),
      showItem: vi.fn(async () => true),
      openExternal: vi.fn(async () => true)
    },
    download: {
      preflight: vi.fn(async () => ({ checked: true, files: [] })),
      remove: vi.fn(async () => ({ ok: true }))
    },
    torrent: { inspect: vi.fn(async () => ({ ok: true, name: 't', files: [] })) }
  } as unknown as Api
}

function installApi(api: Api): void {
  Object.defineProperty(window, 'api', { value: api, configurable: true, writable: true })
}

beforeEach(() => {
  localStorage.clear()
  results = {}
  calls = []
  api = makeApi()
  installApi(api)
})

afterEach(() => {
  cleanup()
})

const activeItem = {
  gid: 'g1',
  status: 'active',
  totalLength: '1000',
  completedLength: '250',
  downloadSpeed: '100',
  uploadSpeed: '0',
  files: [{ path: '/downloads/movie.mkv' }]
}

describe('useDownloads', () => {
  it('normalises active downloads after polling', async () => {
    results['aria2.tellActive'] = [activeItem]
    const { result } = renderHook(() => useDownloads(true))

    await waitFor(() => expect(result.current.active).toHaveLength(1))
    const item = result.current.active[0]
    expect(item.name).toBe('movie.mkv')
    expect(item.progress).toBeCloseTo(0.25)
    expect(item.isTorrent).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('reports the server error for a torrent item', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g2',
        status: 'error',
        totalLength: '10',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        errorCode: '19',
        errorMessage: 'Name resolution failed',
        bittorrent: { info: { name: 'ubuntu.iso' } },
        infoHash: 'abc'
      }
    ]
    const { result } = renderHook(() => useDownloads(true))

    await waitFor(() => expect(result.current.failed).toHaveLength(1))
    expect(result.current.failed[0].isTorrent).toBe(true)
    expect(result.current.failed[0].name).toBe('ubuntu.iso')
    expect(result.current.failed[0].errorCode).toBe(19)
  })

  it('does not poll while the engine is down', async () => {
    const { result } = renderHook(() => useDownloads(false))
    await new Promise((r) => setTimeout(r, 50))
    expect(calls).toHaveLength(0)
    expect(result.current.active).toEqual([])
  })

  it('asks for the download list with its field list intact', async () => {
    // Regression: the main-process sanitiser used to strip the field array,
    // so every poll failed and the list stayed empty while downloads worked.
    renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    const active = calls.find((c) => c.method === 'aria2.tellActive')
    expect(Array.isArray(active?.params[0])).toBe(true)
    expect(active?.params[0]).toContain('gid')
    expect(active?.params[0]).toContain('status')

    const waiting = calls.find((c) => c.method === 'aria2.tellWaiting')
    expect(waiting?.params[0]).toBe(0)
    expect(Array.isArray(waiting?.params[2])).toBe(true)

    const stopped = calls.find((c) => c.method === 'aria2.tellStopped')
    expect(Array.isArray(stopped?.params[2])).toBe(true)
  })

  it('keeps the previous list when a poll fails', async () => {
    results['aria2.tellActive'] = [activeItem]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.active).toHaveLength(1))

    results['aria2.getGlobalStat'] = new Error('temporary failure')
    await waitFor(() => expect(result.current.error).toBeTruthy(), { timeout: 4000 })
    // A transient failure must not blank the list the user is looking at.
    expect(result.current.active).toHaveLength(1)
  })

  it('loads torrent files and applies a deduplicated selection', async () => {
    results['aria2.getFiles'] = [
      { index: '1', path: '/downloads/pack/a.bin', length: '10', selected: 'true' },
      { index: '2', path: '/downloads/pack/b.bin', length: '20', selected: 'false' }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    const files = await result.current.getFiles('gid')
    expect(files).toHaveLength(2)
    expect(calls.some((call) => call.method === 'aria2.getFiles')).toBe(true)

    let selection: Awaited<ReturnType<typeof result.current.selectFiles>> | undefined
    await act(async () => {
      selection = await result.current.selectFiles('gid', [3, 1, 1, 0, -2, 2.5])
    })
    expect(selection).toEqual({ ok: true })
    const change = calls.find((call) => call.method === 'aria2.changeOption')
    expect(change?.params).toEqual(['gid', { 'select-file': '1,3' }])
  })

  it('refuses an empty file selection before calling aria2', async () => {
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let selection: Awaited<ReturnType<typeof result.current.selectFiles>> | undefined
    await act(async () => {
      selection = await result.current.selectFiles('gid', [0, -1])
    })
    expect(selection).toEqual({ ok: false, error: 'no-files' })
    expect(calls.some((call) => call.method === 'aria2.changeOption')).toBe(false)
  })

  it('reveals a single-file download by selecting the file', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g9',
        status: 'complete',
        totalLength: '10',
        completedLength: '10',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads',
        files: [{ path: '/downloads/movie.mkv' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.completed).toHaveLength(1))

    await act(async () => {
      await result.current.reveal('g9')
    })
    expect(api.shell.showItem).toHaveBeenCalledWith('/downloads/movie.mkv')
    expect(api.shell.openPath).not.toHaveBeenCalled()
  })

  it('opens the folder for a multi-file download instead of picking one file', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g10',
        status: 'complete',
        totalLength: '10',
        completedLength: '10',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads/Series',
        bittorrent: { info: { name: 'Series' } },
        files: [{ path: '/downloads/Series/e01.mkv' }, { path: '/downloads/Series/e02.mkv' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.completed).toHaveLength(1))

    await act(async () => {
      await result.current.reveal('g10')
    })
    expect(api.shell.openPath).toHaveBeenCalledWith('/downloads/Series')
    expect(api.shell.showItem).not.toHaveBeenCalled()
  })

  it('reports a download that is no longer listed', async () => {
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.reveal('missing')
    })
    expect(res).toEqual({ ok: false, error: 'not-found' })
  })

  it('deletes the existing file and retries when URIs are available', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g13',
        status: 'error',
        totalLength: '10',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        errorCode: '13',
        dir: '/downloads',
        files: [
          {
            path: '/downloads/movie.mkv',
            uris: [{ uri: 'https://example.com/movie.mkv' }]
          }
        ]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.failed).toHaveLength(1))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.replaceAndRetry('g13')
    })
    expect(api.download.remove).toHaveBeenCalledWith('/downloads', 'movie.mkv')
    expect(res).toEqual({ ok: true })
    expect(calls.some((c) => c.method === 'aria2.addUri')).toBe(true)
  })

  it('tells the caller to re-add the link when a torrent has no URI', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g14',
        status: 'error',
        totalLength: '10',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        errorCode: '13',
        dir: '/downloads',
        bittorrent: { info: { name: 'iso' } },
        files: [{ path: '/downloads/iso' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.failed).toHaveLength(1))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.replaceAndRetry('g14')
    })
    expect(api.download.remove).toHaveBeenCalledWith('/downloads', 'iso')
    expect(res).toEqual({ ok: false, error: 'deleted-readd' })
  })

  it('reports a delete failure instead of pretending it worked', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g15',
        status: 'error',
        totalLength: '10',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        errorCode: '13',
        dir: '/downloads',
        files: [{ path: '/downloads/locked.bin' }]
      }
    ]
    ;(
      api.download.remove as unknown as { mockResolvedValue: (v: unknown) => void }
    ).mockResolvedValue({
      ok: false,
      error: 'permission denied'
    })
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.failed).toHaveLength(1))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.replaceAndRetry('g15')
    })
    expect(res).toEqual({ ok: false, error: 'delete-failed' })
  })

  it('surfaces a polling failure instead of hiding it', async () => {
    results['aria2.getGlobalStat'] = new Error('engine is gone')
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.error).toBeTruthy())
    expect(result.current.error).toContain('engine is gone')
  })

  it('returns a failed action result instead of throwing', async () => {
    results['aria2.pause'] = new Error('cannot pause')
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.pause('g1')
    })
    expect(res).toEqual({ ok: false, error: 'cannot pause' })
  })

  it('returns a successful action result after an RPC action', async () => {
    results['aria2.unpause'] = 'OK'
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let res: { ok: boolean } | undefined
    await act(async () => {
      res = await result.current.resume('g1')
    })
    expect(res).toEqual({ ok: true })
  })

  it('clears finished records with a single purge call', async () => {
    results['aria2.purgeDownloadResult'] = 'OK'
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    await act(async () => {
      await result.current.clearFinished()
    })
    const purges = calls.filter((c) => c.method === 'aria2.purgeDownloadResult')
    expect(purges).toHaveLength(1)
  })

  it('moves a queued item through aria2 changePosition', async () => {
    results['aria2.changePosition'] = 'OK'
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.move('g-queue', -1)
    })
    expect(res).toEqual({ ok: true })
    expect(calls).toContainEqual({
      method: 'aria2.changePosition',
      params: ['g-queue', -1, 'POS_CUR']
    })
  })

  it('reports "no-uri" when a retry has no source link', async () => {
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.retry('g1')
    })
    expect(res?.ok).toBe(false)
    expect(res?.error).toBe('no-uri')
  })

  it('uses source URI names for queued and failed downloads', async () => {
    results['aria2.tellWaiting'] = [
      {
        gid: 'g-wait',
        status: 'waiting',
        totalLength: '0',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        files: [{ uris: [{ uri: 'https://example.com/queued.iso' }] }]
      }
    ]
    results['aria2.tellStopped'] = [
      {
        gid: 'g-missing',
        status: 'error',
        totalLength: '10',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        errorCode: '3',
        files: [{ uris: [{ uri: 'https://example.com/missing.bin' }] }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))

    await waitFor(() => expect(result.current.waiting).toHaveLength(1))
    await waitFor(() => expect(result.current.failed).toHaveLength(1))
    expect(result.current.waiting[0].name).toBe('queued.iso')
    expect(result.current.failed[0].name).toBe('missing.bin')
  })

  it('hides aria2 metadata pseudo-downloads but keeps the real torrent', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'meta',
        status: 'complete',
        totalLength: '242',
        completedLength: '242',
        downloadSpeed: '0',
        uploadSpeed: '0',
        bittorrent: { info: { name: '[METADATA]payload.bin' } },
        followedBy: ['real'],
        files: [{ path: '[MEMORY][METADATA]payload.bin' }]
      },
      {
        gid: 'real',
        status: 'complete',
        totalLength: '10',
        completedLength: '10',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads',
        bittorrent: { info: { name: 'payload.bin' } },
        following: 'meta',
        files: [{ path: '/downloads/payload.bin' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))

    await waitFor(() => expect(result.current.completed).toHaveLength(1))
    expect(result.current.completed[0].gid).toBe('real')
    expect(result.current.completed[0].name).toBe('payload.bin')
  })

  it('marks an active metadata fetch as metadata', async () => {
    results['aria2.tellActive'] = [
      {
        gid: 'meta-active',
        status: 'active',
        totalLength: '0',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        bittorrent: { info: { name: '[METADATA]payload.bin' } },
        files: [{ path: '[MEMORY][METADATA]payload.bin' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.active).toHaveLength(1))
    expect(result.current.active[0].isMetadata).toBe(true)
  })

  it('marks a completed active torrent as seeding', async () => {
    results['aria2.tellActive'] = [
      {
        gid: 'seed',
        status: 'active',
        totalLength: '100',
        completedLength: '100',
        downloadSpeed: '0',
        uploadSpeed: '50',
        seeder: 'true',
        bittorrent: { info: { name: 'seed.iso' } },
        files: [{ path: '/downloads/seed.iso' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.active).toHaveLength(1))
    expect(result.current.active[0].isSeeding).toBe(true)
  })

  it('persists completed and failed history across hook instances', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'g-hist',
        status: 'complete',
        totalLength: '10',
        completedLength: '10',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads',
        files: [{ path: '/downloads/saved.mkv' }]
      }
    ]
    const first = renderHook(() => useDownloads(true))
    await waitFor(() => expect(first.result.current.completed).toHaveLength(1))
    await waitFor(() => expect(localStorage.getItem('spate.history.v1')).toContain('g-hist'))
    first.unmount()

    results['aria2.tellStopped'] = []
    const second = renderHook(() => useDownloads(true))
    await waitFor(() => expect(second.result.current.completed).toHaveLength(1))
    expect(second.result.current.completed[0].name).toBe('saved.mkv')
  })

  it('removes a history-only record without touching aria2', async () => {
    localStorage.setItem(
      'spate.history.v1',
      JSON.stringify([
        {
          gid: 'g-old',
          status: 'complete',
          name: 'old.mkv',
          progress: 1,
          totalLength: 10,
          completedLength: 10,
          downloadSpeed: 0,
          uploadSpeed: 0,
          connections: 0,
          numSeeders: 0,
          errorCode: 0,
          errorMessage: '',
          dir: '/downloads',
          files: [{ path: '/downloads/old.mkv' }],
          isTorrent: false,
          isMagnet: false,
          host: null,
          isMetadata: false,
          isSeeding: false
        }
      ])
    )
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.completed).toHaveLength(1))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.remove('g-old')
    })
    expect(res).toEqual({ ok: true })
    expect(result.current.completed).toHaveLength(0)
    expect(calls.some((call) => call.method === 'aria2.removeDownloadResult')).toBe(false)
  })

  it('preserves per-download options when retrying', async () => {
    results['aria2.addUri'] = 'g-options'
    const options = {
      dir: '/downloads',
      'max-connection-per-server': '2',
      split: '4',
      'max-tries': '6'
    }
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))
    await act(async () => {
      await result.current.addUrls(['https://example.com/options.bin'], options)
    })

    results['aria2.tellStopped'] = [
      {
        gid: 'g-options',
        status: 'error',
        totalLength: '10',
        completedLength: '0',
        downloadSpeed: '0',
        uploadSpeed: '0',
        errorCode: '3',
        dir: '/downloads'
      }
    ]
    await waitFor(() => expect(result.current.failed).toHaveLength(1), { timeout: 4000 })
    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.retry('g-options')
    })

    expect(res).toEqual({ ok: true })
    const adds = calls.filter((call) => call.method === 'aria2.addUri')
    expect(adds.length).toBeGreaterThanOrEqual(2)
    expect(adds[adds.length - 1].params).toEqual([['https://example.com/options.bin'], options])
    expect(calls.some((call) => call.method === 'aria2.getUris')).toBe(false)
    expect(calls.some((call) => call.method === 'aria2.getOption')).toBe(false)
  })

  it('hides followed .torrent descriptors and keeps the real torrent', async () => {
    results['aria2.tellStopped'] = [
      {
        gid: 'desc',
        status: 'complete',
        totalLength: '161',
        completedLength: '161',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads',
        files: [{ path: '/downloads/payload.torrent' }],
        followedBy: ['real']
      },
      {
        gid: 'real',
        status: 'complete',
        totalLength: '10',
        completedLength: '10',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads',
        bittorrent: { info: { name: 'payload.bin' } },
        following: 'desc',
        files: [{ path: '/downloads/payload.bin' }]
      }
    ]
    const { result } = renderHook(() => useDownloads(true))

    await waitFor(() => expect(result.current.completed).toHaveLength(1))
    expect(result.current.completed[0].gid).toBe('real')
    expect(result.current.completed[0].name).toBe('payload.bin')
    await waitFor(() => expect(localStorage.getItem('spate.history.v1')).toContain('"gid":"real"'))
    expect(localStorage.getItem('spate.history.v1')).not.toContain('"gid":"desc"')
  })

  it('removes a descriptor from history once it is followed', async () => {
    const descriptor = {
      gid: 'desc2',
      status: 'complete',
      totalLength: '161',
      completedLength: '161',
      downloadSpeed: '0',
      uploadSpeed: '0',
      dir: '/downloads',
      files: [{ path: '/downloads/payload.torrent' }]
    }
    results['aria2.tellStopped'] = [descriptor]
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(result.current.completed).toHaveLength(1))
    await waitFor(() => expect(localStorage.getItem('spate.history.v1')).toContain('"gid":"desc2"'))

    results['aria2.tellStopped'] = [
      { ...descriptor, followedBy: ['real2'] },
      {
        gid: 'real2',
        status: 'complete',
        totalLength: '10',
        completedLength: '10',
        downloadSpeed: '0',
        uploadSpeed: '0',
        dir: '/downloads',
        bittorrent: { info: { name: 'payload.bin' } },
        following: 'desc2',
        files: [{ path: '/downloads/payload.bin' }]
      }
    ]
    await act(async () => {
      await result.current.refresh()
    })
    await waitFor(() => expect(result.current.completed).toHaveLength(1), { timeout: 4000 })
    expect(result.current.completed[0].gid).toBe('real2')
    await waitFor(() =>
      expect(localStorage.getItem('spate.history.v1')).not.toContain('"gid":"desc2"')
    )
  })
})
