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
        files: [{ path: '/downloads/movie.mkv' }]
      }
    ]
    results['aria2.getUris'] = [{ uri: 'https://example.com/movie.mkv' }]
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
    results['aria2.getUris'] = []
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

  it('reports "no-uri" when a retry has no source link', async () => {
    results['aria2.getUris'] = []
    const { result } = renderHook(() => useDownloads(true))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))

    let res: { ok: boolean; error?: string } | undefined
    await act(async () => {
      res = await result.current.retry('g1')
    })
    expect(res?.ok).toBe(false)
    expect(res?.error).toBe('no-uri')
  })
})
