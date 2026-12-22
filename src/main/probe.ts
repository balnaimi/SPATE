import { lookup } from 'node:dns/promises'
import type { ProbeResult } from '../shared/types'
import { isBlockedHostname, isPrivateAddress } from './validate'

/** True if the HTTP response advertises byte-range (segmented) support. */
export function isRangeSupported(status: number, acceptRanges: string | null): boolean {
  if (status === 206) return true
  if (status < 200 || status >= 300) return false
  return /bytes/i.test(String(acceptRanges || ''))
}

// Per-URL cache of range support. Failures expire quickly so a transient
// network problem does not force single-connection mode for ten minutes.
const CACHE = new Map<string, { result: ProbeResult; ts: number }>()
const CACHE_TTL = 10 * 60 * 1000
const FAILURE_TTL = 30 * 1000
const CACHE_MAX = 500
const MAX_REDIRECTS = 3
const PROBE_TIMEOUT = 10000

function pruneCache(): void {
  const now = Date.now()
  for (const [key, entry] of CACHE) {
    const ttl = entry.result.error ? FAILURE_TTL : CACHE_TTL
    if (now - entry.ts >= ttl) CACHE.delete(key)
  }
  while (CACHE.size > CACHE_MAX) {
    const oldest = CACHE.keys().next().value
    if (oldest === undefined) break
    CACHE.delete(oldest)
  }
}

/** The host must not resolve to a loopback/private/link-local address. */
async function hostIsPublic(hostname: string): Promise<boolean> {
  if (isBlockedHostname(hostname)) return false
  try {
    const addrs = await lookup(hostname, { all: true })
    if (!addrs.length) return false
    return addrs.every((a) => !isPrivateAddress(a.address))
  } catch {
    return false
  }
}

/**
 * Probe a URL to detect whether the server supports byte ranges (i.e. multiple
 * parallel connections / segmented download). Only public http(s) targets are
 * contacted, redirects are bounded and re-validated on every hop, and only the
 * two header values we care about are returned.
 */
export async function probeConnections(rawUrl: string): Promise<ProbeResult> {
  pruneCache()
  const result: ProbeResult = { supportsRanges: false, status: 0, acceptRanges: null, error: null }

  let url: URL
  try {
    url = new URL(String(rawUrl))
  } catch {
    result.error = 'non-http'
    return result
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    result.error = 'non-http'
    return result
  }
  if (isBlockedHostname(url.hostname)) {
    result.error = 'blocked'
    return result
  }

  const key = url.toString()
  const cached = CACHE.get(key)
  if (cached) {
    const ttl = cached.result.error ? FAILURE_TTL : CACHE_TTL
    if (Date.now() - cached.ts < ttl) return cached.result
  }

  try {
    let current = url
    let resp: Response | null = null
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await hostIsPublic(current.hostname))) throw new Error('blocked host')
      resp = await fetch(current, {
        method: 'GET',
        headers: { Range: 'bytes=0-0', 'User-Agent': 'SPATE/1.0' },
        signal: AbortSignal.timeout(PROBE_TIMEOUT),
        redirect: 'manual'
      })
      const location = resp.headers.get('location')
      if (resp.status >= 300 && resp.status < 400 && location) {
        const next = new URL(location, current)
        if (next.protocol !== 'http:' && next.protocol !== 'https:') {
          throw new Error('blocked redirect')
        }
        current = next
        continue
      }
      break
    }
    if (!resp) throw new Error('probe failed')
    result.status = resp.status
    result.acceptRanges = resp.headers.get('accept-ranges')
    result.supportsRanges = isRangeSupported(resp.status, result.acceptRanges)
    try {
      await resp.body?.cancel()
    } catch {
      /* ignore */
    }
  } catch {
    result.error = 'unreachable'
    result.supportsRanges = false
  }

  CACHE.set(key, { result, ts: Date.now() })
  return result
}
