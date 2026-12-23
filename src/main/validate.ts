'use strict'

/**
 * Pure validation helpers shared by the main process and its tests.
 * This module must not import `electron` so it stays unit-testable.
 */
import path from 'node:path'
import net from 'node:net'
import { parseProxyUrl } from '../shared/network'
import type { Category, SchedulerRule, Settings } from '../shared/types'

/* ------------------------------------------------------------------ paths */

/** True when `child` resolves to `parent` itself or something inside it. */
export function isPathInside(child: string, parent: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/** A safe single path segment: no separators, no `.`/`..`, non-empty. */
export function safeFileName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  if (name.includes('/') || name.includes('\\') || name.includes('\0')) return null
  const base = path.basename(name)
  if (!base || base === '.' || base === '..') return null
  return base
}

/**
 * Resolve `dir/<filename>` and require it to stay inside `roots`.
 * Returns the absolute target path, or null when rejected.
 */
export function resolveInsideRoots(
  dir: unknown,
  filename: unknown,
  roots: string[]
): string | null {
  const base = safeFileName(filename)
  if (typeof dir !== 'string' || !dir || !path.isAbsolute(dir) || !base) return null
  const target = path.join(path.resolve(dir), base)
  const inside = roots.some((root) => isPathInside(target, root))
  return inside ? target : null
}

/**
 * Resolve a relative download path (torrent entries may live in sub-folders)
 * against `dir` and require the result to stay inside one of `roots`.
 */
export function resolveRelativeInsideRoots(
  dir: unknown,
  relative: unknown,
  roots: string[]
): string | null {
  if (typeof dir !== 'string' || !dir || !path.isAbsolute(dir)) return null
  if (typeof relative !== 'string' || !relative) return null
  const segments = relative.split('/')
  if (!segments.length) return null
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('\\') || seg.includes('\0')) return null
  }
  const target = path.join(path.resolve(dir), ...segments)
  return roots.some((root) => isPathInside(target, root)) ? target : null
}

/* ------------------------------------------------------------------- rpc */

/** Per-download options the renderer may set on addUri/addTorrent/addMetalink. */
export const ALLOWED_DOWNLOAD_OPTIONS = new Set([
  'dir',
  'max-connection-per-server',
  'split',
  'min-split-size',
  'max-tries',
  'retry-wait',
  'timeout',
  'connect-timeout',
  'max-download-limit',
  'max-upload-limit',
  'seed-time',
  'seed-ratio',
  'http-user',
  'http-passwd',
  'ftp-user',
  'ftp-passwd',
  'private-key'
])

/** Options the renderer may change on an existing download. */
export const ALLOWED_CHANGE_OPTIONS = new Set(['select-file'])

/** Global options the renderer may change on a running engine. */
export const ALLOWED_GLOBAL_OPTIONS = new Set([
  'max-concurrent-downloads',
  'max-overall-download-limit',
  'max-overall-upload-limit'
])

/**
 * Keep only allowlisted keys whose values are strings or numbers, and stringify
 * the values (aria2's RPC expects strings for options).
 */
export function filterAllowedOptions(
  input: unknown,
  allowed: Set<string>
): Record<string, string> | null {
  if (input === undefined || input === null) return {}
  if (typeof input !== 'object' || Array.isArray(input)) return null
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!allowed.has(key)) return null
    if (typeof value === 'string' || typeof value === 'number') {
      out[key] = String(value)
    } else if (value !== undefined && value !== null) {
      return null
    }
  }
  return out
}

/**
 * Sanitise the parameters of a renderer-issued aria2 RPC call.
 *
 * Option objects are filtered against the allowlists. Read/control calls may
 * carry primitives and, for the `keys` argument, a list of field names —
 * anything else (nested objects) is replaced with `undefined` so structured
 * values can never reach the engine.
 */
export function sanitizeRpcParams(method: string, params: unknown[]): unknown[] {
  if (method === 'aria2.addUri') {
    const [uris, options] = params
    if (!Array.isArray(uris) || uris.some((u) => typeof u !== 'string')) {
      throw new Error('invalid URI list')
    }
    const opts = filterAllowedOptions(options, ALLOWED_DOWNLOAD_OPTIONS)
    if (!opts) throw new Error('unsupported download option')
    return [uris, opts]
  }
  if (method === 'aria2.changeOption') {
    const [gid, options] = params
    const opts = filterAllowedOptions(options, ALLOWED_CHANGE_OPTIONS)
    if (!opts) throw new Error('unsupported download option')
    return [gid, opts]
  }
  if (method === 'aria2.changeGlobalOption') {
    const opts = filterAllowedOptions(params[0], ALLOWED_GLOBAL_OPTIONS)
    if (!opts) throw new Error('unsupported global option')
    return [opts]
  }
  return params.map((p) => {
    if (typeof p === 'string' || typeof p === 'number' || typeof p === 'boolean') return p
    // e.g. the `keys` list of aria2.tellActive / tellWaiting / tellStopped.
    if (Array.isArray(p) && p.every((x) => typeof x === 'string')) return [...p]
    return undefined
  })
}

export type PreflightState = 'missing' | 'complete' | 'partial' | 'stalled'

/**
 * Decide what a download would find on disk.
 *
 * `expectedLength` is 0 when the size is not known ahead of time (a plain URL),
 * in which case aria2's own control file is the signal that a transfer was
 * interrupted and will be resumed.
 *
 * When the size *is* known (a torrent), a file that is too small and has no
 * `.aria2` control file cannot be resumed at all: aria2 refuses to touch it
 * (error 13) rather than risk truncating it, so it is reported as `stalled`.
 */
export function classifyDownloadFile(
  exists: boolean,
  size: number,
  hasControlFile: boolean,
  expectedLength: number
): PreflightState {
  if (!exists && !hasControlFile) return 'missing'
  if (expectedLength > 0) {
    if (exists && size >= expectedLength) return 'complete'
    return hasControlFile ? 'partial' : 'stalled'
  }
  if (!exists) return 'partial'
  return hasControlFile ? 'partial' : 'complete'
}

/* --------------------------------------------------------------- settings */

const NUMERIC_BOUNDS: Partial<Record<keyof Settings, [number, number]>> = {
  maxConcurrentDownloads: [1, 32],
  maxConnectionsPerServer: [1, 16],
  split: [1, 16],
  maxTries: [0, 20],
  retryWait: [0, 120],
  timeout: [1, 3600],
  connectTimeout: [1, 3600],
  speedLimitDownload: [0, 10_000_000],
  speedLimitUpload: [0, 10_000_000],
  seedTime: [0, 100_000],
  seedRatio: [0, 100],
  rpcPort: [0, 65_535],
  settingsVersion: [1, 999]
}

/** Keys the renderer is allowed to write through `settings:set`. */
export const WRITABLE_SETTINGS_KEYS = new Set<keyof Settings>([
  'language',
  'downloadDir',
  'maxConcurrentDownloads',
  'maxConnectionsPerServer',
  'split',
  'minSplitSize',
  'maxTries',
  'retryWait',
  'timeout',
  'connectTimeout',
  'speedLimitDownload',
  'speedLimitUpload',
  'seedTime',
  'seedRatio',
  'notifications',
  'minimizeToTray',
  'startMinimized',
  'clipboardWatch',
  'watchFolder',
  'watchFolderCategory',
  'proxy',
  'proxyUser',
  'proxyPass',
  'noProxy',
  'userAgent',
  'categories',
  'scheduler'
])

const MIN_SPLIT_SIZES = new Set(['1M', '5M', '10M', '20M'])

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function clampNumber(key: keyof Settings, n: number): number {
  const bounds = NUMERIC_BOUNDS[key]
  if (!bounds) return n
  return Math.min(bounds[1], Math.max(bounds[0], Math.round(n)))
}

function sanitizeCategories(value: unknown): { items: Category[]; dropped: number } | null {
  if (!Array.isArray(value)) return null
  const items: Category[] = []
  let dropped = 0
  for (const raw of value) {
    if (!isPlainObject(raw)) {
      dropped++
      continue
    }
    const id = raw.id
    const dir = raw.dir
    const ext = raw.extensions
    if (typeof id !== 'string' || !id || typeof dir !== 'string' || !dir) {
      dropped++
      continue
    }
    const trimmedDir = dir.trim()
    if (!trimmedDir || !safeFileName(trimmedDir)) {
      dropped++
      continue
    }
    if (!Array.isArray(ext) || ext.some((e) => typeof e !== 'string')) {
      dropped++
      continue
    }
    items.push({ id, dir: trimmedDir, extensions: ext as string[] })
  }
  return { items, dropped }
}

function sanitizeScheduler(value: unknown): { items: SchedulerRule[]; dropped: number } | null {
  if (!Array.isArray(value)) return null
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/
  const items: SchedulerRule[] = []
  let dropped = 0
  for (const raw of value) {
    if (!isPlainObject(raw)) {
      dropped++
      continue
    }
    const { id, enabled, from, to, speedLimitDownload, speedLimitUpload } = raw
    if (typeof id !== 'string' || !id) {
      dropped++
      continue
    }
    if (typeof from !== 'string' || !hhmm.test(from)) {
      dropped++
      continue
    }
    if (typeof to !== 'string' || !hhmm.test(to)) {
      dropped++
      continue
    }
    const dl = Number(speedLimitDownload)
    const ul = Number(speedLimitUpload)
    items.push({
      id,
      enabled: enabled !== false,
      from,
      to,
      speedLimitDownload: Number.isFinite(dl) && dl > 0 ? Math.round(dl) : 0,
      speedLimitUpload: Number.isFinite(ul) && ul > 0 ? Math.round(ul) : 0
    })
  }
  return { items, dropped }
}

export interface CoerceResult {
  settings: Settings
  repaired: boolean
}

/**
 * Coerce an untrusted object onto the known settings shape: unknown keys and
 * prototype-polluting keys are dropped, wrong types fall back to the default,
 * and numbers are clamped to their valid range.
 */
export function coerceSettings(base: Settings, raw: unknown): CoerceResult {
  const out: Settings = { ...base }
  if (!isPlainObject(raw)) return { settings: out, repaired: raw !== undefined }

  let repaired = false
  for (const key of Object.keys(base) as Array<keyof Settings>) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue
    const value = raw[key]
    const expected = base[key]

    if (key === 'categories') {
      const cats = sanitizeCategories(value)
      if (cats) {
        out.categories = cats.items
        if (cats.dropped > 0) repaired = true
      } else repaired = true
      continue
    }
    if (key === 'scheduler') {
      const rules = sanitizeScheduler(value)
      if (rules) {
        out.scheduler = rules.items
        if (rules.dropped > 0) repaired = true
      } else repaired = true
      continue
    }
    if (typeof expected === 'number') {
      const n = Number(value)
      if (Number.isFinite(n)) {
        if (key === 'seedRatio') {
          const ratio = Math.min(100, Math.max(0, Math.round(n * 100) / 100))
          if (ratio !== n) repaired = true
          out.seedRatio = ratio as never
          continue
        }
        const clamped = clampNumber(key, n)
        if (clamped !== n) repaired = true
        out[key] = clamped as never
      } else repaired = true
      continue
    }
    if (typeof expected === 'boolean') {
      if (typeof value === 'boolean') out[key] = value as never
      else repaired = true
      continue
    }
    if (typeof expected === 'string') {
      if (typeof value !== 'string') {
        repaired = true
        continue
      }
      if (key === 'watchFolder') {
        const folder = value.trim()
        if (
          folder.length > 4096 ||
          (folder && (!path.isAbsolute(folder) || folder.includes('\0')))
        ) {
          repaired = true
          continue
        }
        out.watchFolder = folder
        continue
      }
      if (key === 'watchFolderCategory') {
        if (value.length > 128 || value.includes('\0')) {
          repaired = true
          continue
        }
        out.watchFolderCategory = value
        continue
      }
      if (key === 'proxy') {
        const proxy = parseProxyUrl(value)
        if (!proxy.ok) {
          out.proxy = ''
          repaired = true
          continue
        }
        out.proxy = proxy.value
        if (proxy.value !== value) repaired = true
        continue
      }
      if (key === 'proxyUser' || key === 'proxyPass') {
        const limit = key === 'proxyUser' ? 256 : 1024
        if (value.length > limit || /[\0\r\n]/.test(value)) {
          repaired = true
          continue
        }
        out[key] = value as never
        continue
      }
      if (key === 'noProxy') {
        const valueText = value.trim()
        if (valueText.length > 4096 || /[\0\r\n]/.test(valueText)) {
          repaired = true
          continue
        }
        out.noProxy = valueText
        continue
      }
      if (key === 'userAgent') {
        const agent = value.trim()
        if (agent.length > 1024 || /[\0\r\n]/.test(agent)) {
          repaired = true
          continue
        }
        out.userAgent = agent
        continue
      }
      if (key === 'minSplitSize' && !MIN_SPLIT_SIZES.has(value)) {
        repaired = true
        continue
      }
      if (key === 'language' && value !== 'ar' && value !== 'en') {
        repaired = true
        continue
      }
      out[key] = value as never
    }
  }
  if (
    out.watchFolderCategory &&
    !out.categories.some((category) => category.id === out.watchFolderCategory)
  ) {
    out.watchFolderCategory = ''
    repaired = true
  }
  return { settings: out, repaired }
}

/** Settings safe to hand to the renderer (no engine secret). */
export function publicSettings(s: Settings): Omit<Settings, 'rpcSecret'> {
  const copy: Record<string, unknown> = { ...s }
  delete copy.rpcSecret
  return copy as unknown as Omit<Settings, 'rpcSecret'>
}

/* ------------------------------------------------------------------- ssrf */

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const part of parts) {
    const octet = Number(part)
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null
    n = n * 256 + octet
  }
  return n
}

/** True for loopback, private, link-local, CGNAT, multicast and reserved IPv4. */
export function isPrivateIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip)
  if (n === null) return true
  const inRange = (cidr: string, bits: number): boolean => {
    const base = ipv4ToInt(cidr)
    if (base === null) return false
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return (n & mask) === (base & mask)
  }
  return (
    inRange('0.0.0.0', 8) ||
    inRange('10.0.0.0', 8) ||
    inRange('100.64.0.0', 10) ||
    inRange('127.0.0.0', 8) ||
    inRange('169.254.0.0', 16) ||
    inRange('172.16.0.0', 12) ||
    inRange('192.0.0.0', 24) ||
    inRange('192.168.0.0', 16) ||
    inRange('198.18.0.0', 15) ||
    inRange('224.0.0.0', 4) ||
    inRange('240.0.0.0', 4)
  )
}

/** True for loopback, unique-local, link-local and multicast IPv6. */
export function isPrivateIPv6(ip: string): boolean {
  const v = ip.toLowerCase()
  if (v === '::1' || v === '::') return true
  if (v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb'))
    return true
  if (v.startsWith('fc') || v.startsWith('fd')) return true
  if (v.startsWith('ff')) return true
  // IPv4-mapped (::ffff:a.b.c.d)
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return isPrivateIPv4(mapped[1])
  return false
}

export function isPrivateAddress(ip: string): boolean {
  const version = net.isIP(ip)
  if (version === 4) return isPrivateIPv4(ip)
  if (version === 6) return isPrivateIPv6(ip)
  return true
}

const BLOCKED_HOST_SUFFIXES = ['.local', '.localhost', '.internal', '.home.arpa']

/** Reject obviously-internal hostnames and private literal addresses. */
export function isBlockedHostname(hostname: string): boolean {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '')
  if (!host) return true
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) return true
  if (net.isIP(host)) return isPrivateAddress(host)
  return false
}

/** http(s) URL whose host is not an internal target. */
export function isAllowedProbeUrl(raw: string): URL | null {
  let url: URL
  try {
    url = new URL(String(raw))
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (isBlockedHostname(url.hostname)) return null
  return url
}
