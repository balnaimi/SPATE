import type { BtInfo, FileInfo } from './types'

const METADATA_MARKER = '[METADATA]'

/** True for aria2's internal torrent-metadata pseudo downloads. */
export function isMetadataName(value: unknown): boolean {
  return typeof value === 'string' && value.toLowerCase().includes(METADATA_MARKER.toLowerCase())
}

function basename(value: string): string {
  const parts = value.split('/').filter(Boolean)
  return parts[parts.length - 1] || value
}

/**
 * Best-effort display name for a transfer when aria2 has not assigned a path
 * yet. This is what makes queued and failed HTTP items readable instead of
 * showing their GID.
 */
export function uriFileName(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null
  if (/^magnet:/i.test(raw)) {
    try {
      const dn = new URL(raw).searchParams.get('dn')?.trim()
      return dn || null
    } catch {
      return null
    }
  }
  try {
    const url = new URL(raw)
    const parts = url.pathname.split('/').filter(Boolean)
    if (!parts.length) return null
    try {
      return decodeURIComponent(parts[parts.length - 1]) || null
    } catch {
      return parts[parts.length - 1]
    }
  } catch {
    return null
  }
}

export interface TransferNameInput {
  gid: string
  files?: FileInfo[]
  bittorrent?: BtInfo
}

/**
 * The name shown in the download list, notifications, and diagnostics. It uses
 * the first trustworthy source: torrent metadata, a resolved file path, or the
 * source URI (which is available for queued and failed transfers).
 */
export function transferName(input: TransferNameInput): string {
  const torrentName = input.bittorrent?.info?.name
  if (typeof torrentName === 'string' && torrentName.trim()) return torrentName.trim()

  for (const file of input.files ?? []) {
    if (typeof file.path === 'string' && file.path.trim()) return basename(file.path.trim())
  }
  for (const file of input.files ?? []) {
    for (const entry of file.uris ?? []) {
      const name = uriFileName(entry.uri)
      if (name) return name
    }
  }
  return input.gid
}

/** Detect the lower-level aria2 metadata transfer that precedes a magnet. */
export function isMetadataTransfer(input: TransferNameInput): boolean {
  if (isMetadataName(input.bittorrent?.info?.name)) return true
  for (const file of input.files ?? []) {
    if (isMetadataName(file.path)) return true
    for (const entry of file.uris ?? []) {
      if (isMetadataName(uriFileName(entry.uri))) return true
    }
  }
  return false
}
