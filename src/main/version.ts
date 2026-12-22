export const UPDATE_API = 'https://api.github.com'
export const UPDATE_REPO = 'balnaimi/SPATE'
export const RELEASES_URL = `https://github.com/${UPDATE_REPO}/releases`

const TRUSTED_HOST = 'github.com'
const ASSET_PATH = `/${UPDATE_REPO}/releases/download/`
const REPO_PATH = `/${UPDATE_REPO}/`

export interface LatestRelease {
  tag: string
  name: string
  /** Direct AppImage URL, empty when the release has no trusted asset. */
  url: string
  /** `.sha256` companion asset, empty when not published. */
  sha256Url: string
  sourceUrl: string
}

/**
 * Compare two semantic version strings (optionally prefixed with "v").
 * Returns 1 if a > b, -1 if a < b, and 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const na = (a || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const nb = (b || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const len = Math.max(na.length, nb.length, 3)
  for (let i = 0; i < len; i++) {
    const x = na[i] ?? 0
    const y = nb[i] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

/**
 * Release asset URLs are only trusted when they point at our own repository's
 * release download path — a hijacked API response must never be able to send
 * the user somewhere else.
 */
export function isTrustedAssetUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw) return false
  try {
    const url = new URL(raw)
    return (
      url.protocol === 'https:' &&
      url.hostname === TRUSTED_HOST &&
      url.pathname.startsWith(ASSET_PATH)
    )
  } catch {
    return false
  }
}

/** A release page URL on our own repository, used for the "source code" link. */
export function isTrustedPageUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw) return false
  try {
    const url = new URL(raw)
    return (
      url.protocol === 'https:' &&
      url.hostname === TRUSTED_HOST &&
      url.pathname.startsWith(REPO_PATH)
    )
  } catch {
    return false
  }
}

interface ReleaseAsset {
  name?: string
  browser_download_url?: string
}

/** Find the AppImage (and its checksum) for an exact version, by asset name. */
export function selectReleaseAssets(
  assets: ReleaseAsset[] | undefined,
  version: string
): { url: string; sha256Url: string } {
  const list = Array.isArray(assets) ? assets : []
  const wanted = `spate-${version}.AppImage`
  const find = (name: string): string => {
    const hit = list.find((a) => a && a.name === name && isTrustedAssetUrl(a.browser_download_url))
    return hit?.browser_download_url || ''
  }
  return { url: find(wanted), sha256Url: find(`${wanted}.sha256`) }
}

/**
 * Pick the highest, non-draft, non-prerelease release from a GitHub releases
 * response, resolving the download to a pinned, trusted asset.
 */
export function latestReleaseInfo(releases: unknown[]): LatestRelease | null {
  const list = Array.isArray(releases) ? releases : []
  let best: LatestRelease | null = null
  let bestTag = ''

  for (const raw of list) {
    const r = raw as {
      draft?: boolean
      prerelease?: boolean
      tag_name?: string
      name?: string
      html_url?: string
      assets?: ReleaseAsset[]
    }
    if (r.draft || r.prerelease) continue
    const tag = (r.tag_name || '').replace(/^v/i, '')
    if (!tag) continue

    if (!best || compareVersions(tag, bestTag) > 0) {
      const assets = selectReleaseAssets(r.assets, tag)
      bestTag = tag
      best = {
        tag,
        name: r.name || r.tag_name || tag,
        url: assets.url,
        sha256Url: assets.sha256Url,
        sourceUrl: isTrustedPageUrl(r.html_url) ? (r.html_url as string) : RELEASES_URL
      }
    }
  }

  return best
}
