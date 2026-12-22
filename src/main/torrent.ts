import { decodeBencode, type BValue } from './bencode'
import { isAllowedProbeUrl } from './validate'

/** One file inside a torrent, relative to the download folder. */
export interface TorrentEntry {
  path: string
  length: number
}

export interface TorrentInfo {
  name: string
  files: TorrentEntry[]
}

const MAX_TORRENT_BYTES = 10 * 1024 * 1024
const MAX_REDIRECTS = 3

function isDict(v: BValue | undefined): v is { [key: string]: BValue } {
  return !!v && typeof v === 'object' && !Buffer.isBuffer(v) && !Array.isArray(v)
}

/** Reject anything that would escape the download folder. */
function safeSegments(parts: string[]): string[] | null {
  const out: string[] = []
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || part.includes('/') || part.includes('\\')) {
      return null
    }
    out.push(part)
  }
  return out.length ? out : null
}

/**
 * Read the file list out of a .torrent so the caller can tell the user what is
 * about to be downloaded — and whether any of it is already on disk.
 */
export function parseTorrent(buf: Buffer): TorrentInfo {
  const root = decodeBencode(buf)
  if (!isDict(root)) throw new Error('not a torrent file')
  const info = root.info
  if (!isDict(info)) throw new Error('torrent has no info dictionary')

  const nameBuf = info.name
  const name = Buffer.isBuffer(nameBuf) ? nameBuf.toString('utf8').trim() : ''
  if (!name) throw new Error('torrent has no name')
  const rootSegments = safeSegments([name])
  if (!rootSegments) throw new Error('torrent name is not a safe path')

  const rawFiles = info.files
  if (Array.isArray(rawFiles)) {
    const files: TorrentEntry[] = []
    for (const raw of rawFiles) {
      if (!isDict(raw)) continue
      const length = typeof raw.length === 'number' ? raw.length : 0
      const rawPath = raw.path
      if (!Array.isArray(rawPath)) continue
      const parts = rawPath
        .filter((p): p is Buffer => Buffer.isBuffer(p))
        .map((p) => p.toString('utf8'))
      const segs = safeSegments(parts)
      if (!segs) continue
      files.push({ path: [name, ...segs].join('/'), length })
    }
    if (!files.length) throw new Error('torrent lists no usable files')
    return { name, files }
  }

  // Single-file torrent: the only file is called `name`.
  const length = typeof info.length === 'number' ? info.length : 0
  return { name, files: [{ path: name, length }] }
}

/**
 * Fetch a .torrent over http(s). Only public hosts are contacted, redirects are
 * bounded and re-validated, and the response is capped.
 */
export async function fetchTorrent(url: string): Promise<Buffer> {
  let current = isAllowedProbeUrl(url)
  if (!current) throw new Error('blocked address')

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, {
      headers: { Accept: 'application/x-bittorrent, application/octet-stream' },
      signal: AbortSignal.timeout(15000),
      redirect: 'manual'
    })
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      const next = isAllowedProbeUrl(new URL(location, current).toString())
      if (!next) throw new Error('blocked redirect')
      current = next
      continue
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const length = Number(res.headers.get('content-length') || 0)
    if (length > MAX_TORRENT_BYTES) throw new Error('torrent file is too large')
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > MAX_TORRENT_BYTES) throw new Error('torrent file is too large')
    return buf
  }
  throw new Error('too many redirects')
}
