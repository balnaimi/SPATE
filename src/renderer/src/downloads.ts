import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BtInfo, DownloadItem, FileInfo, GlobalStat } from '../../shared/types'
import { getErrorMessage } from './lib'
import { isMetadataTransfer, transferName } from '../../shared/naming'

const STATUS_KEYS = [
  'gid',
  'status',
  'totalLength',
  'completedLength',
  'downloadSpeed',
  'uploadSpeed',
  'files',
  'bittorrent',
  'dir',
  'connections',
  'numSeeders',
  'errorCode',
  'errorMessage',
  'infoHash',
  'followedBy',
  'following',
  'seeder'
]

const POLL_MS = 1000
const MAX_RESULTS = 500
const HISTORY_STORAGE_KEY = 'spate.history.v1'
const MAX_HISTORY = 200
const MAX_HISTORY_FILES = 50

export interface NormalizedItem {
  gid: string
  status: string
  name: string
  progress: number
  totalLength: number
  completedLength: number
  downloadSpeed: number
  uploadSpeed: number
  connections: number
  numSeeders: number
  errorCode: number
  errorMessage: string
  dir: string
  files: FileInfo[]
  bittorrent?: BtInfo
  infoHash?: string
  followedBy?: string[]
  following?: string
  isTorrent: boolean
  isMagnet: boolean
  host: string | null
  isMetadata: boolean
  isSeeding: boolean
}

export type ActionResult = { ok: true } | { ok: false; error: string }

function num(value: unknown): number {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

function sourceHost(item: DownloadItem): { host: string | null; isMagnet: boolean } {
  for (const file of item.files ?? []) {
    for (const uri of file.uris ?? []) {
      if (!uri.uri) continue
      if (/^magnet:/i.test(uri.uri)) return { host: null, isMagnet: true }
      try {
        const parsed = new URL(uri.uri)
        if (
          parsed.protocol === 'http:' ||
          parsed.protocol === 'https:' ||
          parsed.protocol === 'ftp:'
        ) {
          return { host: parsed.hostname.replace(/^www\./i, ''), isMagnet: false }
        }
      } catch {
        /* not a URL we can show */
      }
    }
  }
  return { host: null, isMagnet: false }
}

function normalize(item: DownloadItem): NormalizedItem {
  const total = num(item.totalLength)
  const completed = num(item.completedLength)
  const source = sourceHost(item)
  const isTorrent = !!(item.bittorrent?.info || item.infoHash || item.bittorrent?.infoHash)
  const isMetadata = isMetadataTransfer(item)
  const isSeeding = item.seeder === true || item.seeder === 'true'
  return {
    gid: item.gid,
    status: item.status,
    name: transferName(item),
    progress: total > 0 ? Math.min(1, completed / total) : 0,
    totalLength: total,
    completedLength: completed,
    downloadSpeed: num(item.downloadSpeed),
    uploadSpeed: num(item.uploadSpeed),
    connections: num(item.connections),
    numSeeders: num(item.numSeeders),
    errorCode: num(item.errorCode),
    errorMessage: typeof item.errorMessage === 'string' ? item.errorMessage : '',
    dir: item.dir || '',
    files: item.files ?? [],
    bittorrent: item.bittorrent,
    infoHash: item.infoHash,
    followedBy: item.followedBy,
    following: item.following,
    isTorrent,
    isMagnet: source.isMagnet,
    host: source.host,
    isMetadata,
    isSeeding
  }
}

export function errorText(error: unknown): string {
  return getErrorMessage(error)
}

function historyFileLimit(files: FileInfo[]): FileInfo[] {
  return files.slice(0, MAX_HISTORY_FILES)
}

function historySignature(item: NormalizedItem): string {
  return [
    item.status,
    item.name,
    item.totalLength,
    item.completedLength,
    item.errorCode,
    item.errorMessage,
    item.dir,
    item.isTorrent,
    item.isMagnet,
    item.files.length,
    item.files[0]?.path ?? ''
  ].join('|')
}

function readHistory(): NormalizedItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    const items: NormalizedItem[] = []
    for (const raw of parsed.slice(-MAX_HISTORY)) {
      if (!raw || typeof raw !== 'object') continue
      const item = raw as Partial<NormalizedItem>
      if (!item || typeof item.gid !== 'string' || typeof item.name !== 'string') continue
      if (item.status !== 'complete' && item.status !== 'error') continue
      if (item.isMetadata) continue
      if (Array.isArray(item.followedBy) && item.followedBy.length > 0) continue
      items.push({
        gid: item.gid,
        status: item.status,
        name: item.name,
        progress: Number(item.progress) || 0,
        totalLength: Number(item.totalLength) || 0,
        completedLength: Number(item.completedLength) || 0,
        downloadSpeed: 0,
        uploadSpeed: 0,
        connections: Number(item.connections) || 0,
        numSeeders: Number(item.numSeeders) || 0,
        errorCode: Number(item.errorCode) || 0,
        errorMessage: typeof item.errorMessage === 'string' ? item.errorMessage : '',
        dir: typeof item.dir === 'string' ? item.dir : '',
        files: Array.isArray(item.files) ? historyFileLimit(item.files) : [],
        bittorrent: item.bittorrent,
        infoHash: typeof item.infoHash === 'string' ? item.infoHash : undefined,
        followedBy: Array.isArray(item.followedBy) ? item.followedBy : undefined,
        following: typeof item.following === 'string' ? item.following : undefined,
        isTorrent: Boolean(item.isTorrent),
        isMagnet: Boolean(item.isMagnet),
        host: typeof item.host === 'string' ? item.host : null,
        isMetadata: false,
        isSeeding: false
      })
    }
    return items
  } catch {
    return []
  }
}

function mergeHistory(previous: NormalizedItem[], incoming: NormalizedItem[]): NormalizedItem[] {
  if (!incoming.length) return previous
  const byGid = new Map(previous.map((item) => [item.gid, item]))
  let changed = false
  for (const item of incoming) {
    const old = byGid.get(item.gid)
    if (!old || historySignature(old) !== historySignature(item)) {
      byGid.set(item.gid, item)
      changed = true
    }
  }
  if (!changed) return previous
  return [...byGid.values()].slice(-MAX_HISTORY)
}

export interface DownloadsApi {
  active: NormalizedItem[]
  waiting: NormalizedItem[]
  completed: NormalizedItem[]
  failed: NormalizedItem[]
  globalStat: {
    downloadSpeed: number
    uploadSpeed: number
    numActive: number
    numWaiting: number
    numStopped: number
  }
  error: string | null
  refresh: () => Promise<void>
  addUrls: (urls: string[], options?: Record<string, unknown>) => Promise<unknown>
  addTorrentFile: (filePath: string, options?: Record<string, unknown>) => Promise<unknown>
  addMetalinkFile: (filePath: string, options?: Record<string, unknown>) => Promise<unknown>
  getFiles: (gid: string) => Promise<FileInfo[]>
  selectFiles: (gid: string, indices: number[]) => Promise<ActionResult>
  pause: (gid: string) => Promise<ActionResult>
  resume: (gid: string) => Promise<ActionResult>
  pauseAll: () => Promise<ActionResult>
  resumeAll: () => Promise<ActionResult>
  move: (gid: string, direction: -1 | 1) => Promise<ActionResult>
  remove: (gid: string) => Promise<ActionResult>
  clearFinished: () => Promise<ActionResult>
  retry: (gid: string) => Promise<ActionResult>
  reveal: (gid: string) => Promise<ActionResult>
  replaceAndRetry: (gid: string) => Promise<ActionResult>
}

export function useDownloads(ready: boolean): DownloadsApi {
  const [active, setActive] = useState<NormalizedItem[]>([])
  const [waiting, setWaiting] = useState<NormalizedItem[]>([])
  const [history, setHistory] = useState<NormalizedItem[]>(() => readHistory())
  const historyRef = useRef(history)
  historyRef.current = history
  const liveStopped = useRef(new Set<string>())
  /** GIDs of torrent/metalink descriptors that should never reach the UI. */
  const discarded = useRef(new Set<string>())
  const completed = useMemo(
    () => history.filter((item) => item.status === 'complete' && !item.followedBy?.length),
    [history]
  )
  const failed = useMemo(
    () => history.filter((item) => item.status === 'error' && !item.followedBy?.length),
    [history]
  )
  const [globalStat, setGlobalStat] = useState({
    downloadSpeed: 0,
    uploadSpeed: 0,
    numActive: 0,
    numWaiting: 0,
    numStopped: 0
  })
  const [error, setError] = useState<string | null>(null)

  const readyRef = useRef(ready)
  readyRef.current = ready
  /** Monotonic poll id: only the newest poll may apply its snapshot. */
  const seq = useRef(0)
  const polling = useRef(false)
  /** Source URLs/options for current-session downloads, used by Retry. */
  const sources = useRef(new Map<string, { uris: string[]; options: Record<string, unknown> }>())

  const poll = useCallback(async (force: boolean): Promise<void> => {
    if (!readyRef.current) return
    if (polling.current && !force) return
    const mine = ++seq.current
    polling.current = true
    try {
      const [stat, activeResult, waitingResult, stoppedResult] = await Promise.all([
        window.api.rpc.call('aria2.getGlobalStat', []),
        window.api.rpc.call('aria2.tellActive', [STATUS_KEYS]),
        window.api.rpc.call('aria2.tellWaiting', [0, MAX_RESULTS, STATUS_KEYS]),
        window.api.rpc.call('aria2.tellStopped', [0, MAX_RESULTS, STATUS_KEYS])
      ])
      if (mine !== seq.current) return
      const global = (stat || {}) as GlobalStat
      setGlobalStat({
        downloadSpeed: num(global.downloadSpeed),
        uploadSpeed: num(global.uploadSpeed),
        numActive: num(global.numActive),
        numWaiting: num(global.numWaiting),
        numStopped: num(global.numStopped)
      })
      const activeRaw = ((activeResult || []) as DownloadItem[]).map(normalize)
      const waitingRaw = ((waitingResult || []) as DownloadItem[]).map(normalize)
      const stoppedRaw = ((stoppedResult || []) as DownloadItem[]).map(normalize)
      for (const item of [...activeRaw, ...waitingRaw, ...stoppedRaw]) {
        if (item.followedBy?.length) discarded.current.add(item.gid)
      }
      const visible = (item: NormalizedItem): boolean =>
        !discarded.current.has(item.gid) &&
        !item.followedBy?.length &&
        !(item.isMetadata && item.status === 'complete')
      setActive(activeRaw.filter(visible))
      setWaiting(waitingRaw.filter(visible))
      liveStopped.current = new Set(stoppedRaw.map((item) => item.gid))
      const stopped = stoppedRaw.filter(visible)
      const finished = stopped.filter(
        (item) => (item.status === 'complete' || item.status === 'error') && !item.isMetadata
      )
      setHistory((previous) => {
        let base = previous
        if (discarded.current.size > 0) {
          const cleaned = previous.filter((item) => !discarded.current.has(item.gid))
          if (cleaned.length !== previous.length) base = cleaned
        }
        return mergeHistory(base, finished)
      })
      setError(null)
    } catch (pollError) {
      if (mine === seq.current) setError(errorText(pollError))
    } finally {
      if (mine === seq.current) polling.current = false
    }
  }, [])

  const refresh = useCallback(() => poll(false), [poll])
  /** Force a poll even while one is in flight (used right after an action). */
  const refreshNow = useCallback(() => poll(true), [poll])

  useEffect(() => {
    if (!ready) {
      polling.current = false
      seq.current++
      return
    }
    const timer = setInterval(() => void refresh(), POLL_MS)
    void refresh()
    return () => clearInterval(timer)
  }, [ready, refresh])

  useEffect(() => {
    try {
      localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(
          history
            .slice(-MAX_HISTORY)
            .filter((item) => !item.followedBy?.length)
            .map((item) => ({
              ...item,
              files: historyFileLimit(item.files)
            }))
        )
      )
    } catch {
      /* storage can be unavailable or full; history is a convenience */
    }
  }, [history])

  const addUrls = useCallback(
    async (urls: string[], options?: Record<string, unknown>) => {
      const opts = options || {}
      const result = await window.api.rpc.call('aria2.addUri', [urls, opts])
      const gids = Array.isArray(result)
        ? result.filter((gid): gid is string => typeof gid === 'string')
        : typeof result === 'string'
          ? [result]
          : []
      for (const gid of gids) sources.current.set(gid, { uris: [...urls], options: { ...opts } })
      void refreshNow()
      return result
    },
    [refreshNow]
  )

  const addTorrentFile = useCallback(
    async (filePath: string, options?: Record<string, unknown>) => {
      const result = await window.api.rpc.addTorrent(filePath, options || {})
      void refreshNow()
      return result
    },
    [refreshNow]
  )

  const addMetalinkFile = useCallback(
    async (filePath: string, options?: Record<string, unknown>) => {
      const result = await window.api.rpc.addMetalink(filePath, options || {})
      void refreshNow()
      return result
    },
    [refreshNow]
  )

  const getFiles = useCallback(async (gid: string): Promise<FileInfo[]> => {
    const result = await window.api.rpc.call('aria2.getFiles', [gid])
    return Array.isArray(result) ? (result as FileInfo[]) : []
  }, [])

  /** Wrap an RPC action so failures surface instead of vanishing. */
  const act = useCallback(
    async (fn: () => Promise<unknown>): Promise<ActionResult> => {
      try {
        await fn()
        await refreshNow()
        return { ok: true }
      } catch (actionError) {
        return { ok: false, error: errorText(actionError) }
      }
    },
    [refreshNow]
  )

  const pause = useCallback(
    (gid: string) => act(() => window.api.rpc.call('aria2.pause', [gid])),
    [act]
  )
  const resume = useCallback(
    (gid: string) => act(() => window.api.rpc.call('aria2.unpause', [gid])),
    [act]
  )
  const pauseAll = useCallback(() => act(() => window.api.rpc.call('aria2.pauseAll', [])), [act])
  const resumeAll = useCallback(() => act(() => window.api.rpc.call('aria2.unpauseAll', [])), [act])
  const selectFiles = useCallback(
    (gid: string, indices: number[]): Promise<ActionResult> => {
      const selected = Array.from(
        new Set(indices.filter((index) => Number.isInteger(index) && index > 0))
      ).sort((a, b) => a - b)
      if (!selected.length) return Promise.resolve({ ok: false, error: 'no-files' })
      return act(() =>
        window.api.rpc.call('aria2.changeOption', [gid, { 'select-file': selected.join(',') }])
      )
    },
    [act]
  )
  const move = useCallback(
    (gid: string, direction: -1 | 1) =>
      act(() => window.api.rpc.call('aria2.changePosition', [gid, direction, 'POS_CUR'])),
    [act]
  )

  const remove = useCallback(
    async (gid: string): Promise<ActionResult> => {
      const errors: string[] = []
      const fromHistory = historyRef.current.some((entry) => entry.gid === gid)
      sources.current.delete(gid)
      if (fromHistory && !liveStopped.current.has(gid)) {
        // A completed/failed record restored from local history is no longer
        // present in the engine; removing it is a pure list operation.
        setHistory((previous) => previous.filter((entry) => entry.gid !== gid))
        await refreshNow()
        return { ok: true }
      }
      // `remove` (not forceRemove) lets aria2 unregister torrent trackers.
      try {
        await window.api.rpc.call('aria2.remove', [gid])
      } catch (removeError) {
        errors.push(errorText(removeError))
      }
      try {
        await window.api.rpc.call('aria2.removeDownloadResult', [gid])
      } catch (removeError) {
        errors.push(errorText(removeError))
      }
      await refreshNow()
      if (errors.length < 2) {
        setHistory((previous) => previous.filter((entry) => entry.gid !== gid))
      }
      // The result entry can appear a moment after removal: retry once.
      try {
        const stopped = (await window.api.rpc.call('aria2.tellStopped', [
          0,
          MAX_RESULTS,
          ['gid']
        ])) as Array<{ gid?: string }>
        if (Array.isArray(stopped) && stopped.some((item) => item.gid === gid)) {
          await window.api.rpc.call('aria2.removeDownloadResult', [gid])
          await refreshNow()
        }
      } catch {
        /* the refresh above already shows the truth */
      }
      return errors.length >= 2 ? { ok: false, error: errors[errors.length - 1] } : { ok: true }
    },
    [refreshNow]
  )

  const clearFinished = useCallback(async (): Promise<ActionResult> => {
    try {
      await window.api.rpc.call('aria2.purgeDownloadResult', [])
    } catch (purgeError) {
      return { ok: false, error: errorText(purgeError) }
    }
    setHistory([])
    liveStopped.current.clear()
    await refreshNow()
    return { ok: true }
  }, [refreshNow])

  const find = useCallback(
    (gid: string): NormalizedItem | undefined =>
      [...active, ...waiting, ...completed, ...failed].find((item) => item.gid === gid),
    [active, waiting, completed, failed]
  )

  const retry = useCallback(
    async (gid: string): Promise<ActionResult> => {
      const source = sources.current.get(gid)
      const item = find(gid)
      const urls = source?.uris?.length
        ? source.uris
        : (item?.files ?? []).flatMap((file) =>
            (file.uris ?? []).map((uri) => uri.uri).filter((uri): uri is string => !!uri)
          )
      if (!urls.length) return { ok: false, error: 'no-uri' }
      const options: Record<string, unknown> = { ...(source?.options ?? {}) }
      if (!options.dir && item?.dir) options.dir = item.dir
      try {
        sources.current.delete(gid)
        await window.api.rpc.call('aria2.removeDownloadResult', [gid]).catch(() => {})
        const result = await window.api.rpc.call('aria2.addUri', [urls, options])
        const newGid = typeof result === 'string' ? result : ''
        if (newGid) sources.current.set(newGid, { uris: [...urls], options: { ...options } })
        setHistory((previous) => previous.filter((entry) => entry.gid !== gid))
        await refreshNow()
        return { ok: true }
      } catch (retryError) {
        return { ok: false, error: errorText(retryError) }
      }
    },
    [find, refreshNow]
  )

  /**
   * aria2 refuses to touch an existing file without a `.aria2` control file
   * (error 13) to avoid truncating it. Deleting it is the only way forward, so
   * that is what this does before retrying. A torrent has no URI of its own to
   * re-add, so the caller is told to add the link again in that case.
   */
  const replaceAndRetry = useCallback(
    async (gid: string): Promise<ActionResult> => {
      const item = find(gid)
      if (!item) return { ok: false, error: 'not-found' }
      const files = item.files.filter((file) => !!file.path)
      const dir =
        item.dir || (files[0]?.path ? String(files[0].path).replace(/\/[^/]*$/, '') : null)
      if (!dir) return { ok: false, error: 'not-found' }

      let removed = 0
      for (const file of files) {
        const fullPath = String(file.path)
        const prefix = dir.replace(/\/+$/, '') + '/'
        const relative = fullPath.startsWith(prefix)
          ? fullPath.slice(prefix.length)
          : fullPath.split('/').pop()
        if (!relative) continue
        const result = await window.api.download.remove(dir, relative)
        if (result.ok) removed++
      }
      if (!removed) return { ok: false, error: 'delete-failed' }

      await window.api.rpc.call('aria2.removeDownloadResult', [gid]).catch(() => {})
      const retried = await retry(gid)
      await refreshNow()
      return retried.ok ? { ok: true } : { ok: false, error: 'deleted-readd' }
    },
    [find, refreshNow, retry]
  )

  /**
   * Show the download in the file manager. A single-file download is revealed
   * with the file selected; a multi-file (torrent) download opens its folder,
   * since selecting one of many files would be arbitrary.
   */
  const reveal = useCallback(
    async (gid: string): Promise<ActionResult> => {
      const item = find(gid)
      if (!item) return { ok: false, error: 'not-found' }
      const files = item.files.filter((file) => !!file.path)
      const dir =
        item.dir || (files[0]?.path ? String(files[0].path).replace(/\/[^/]*$/, '') : null)

      if (files.length === 1 && files[0].path) {
        if (await window.api.shell.showItem(files[0].path)) return { ok: true }
      }
      if (!dir) return { ok: false, error: 'not-found' }
      const result = await window.api.shell.openPath(dir)
      return result.ok ? { ok: true } : { ok: false, error: result.error || 'open-failed' }
    },
    [find]
  )

  return {
    active,
    waiting,
    completed,
    failed,
    globalStat,
    error,
    refresh,
    addUrls,
    addTorrentFile,
    addMetalinkFile,
    getFiles,
    selectFiles,
    pause,
    resume,
    pauseAll,
    resumeAll,
    move,
    remove,
    clearFinished,
    retry,
    reveal,
    replaceAndRetry
  }
}
