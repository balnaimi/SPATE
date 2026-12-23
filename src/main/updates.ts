import { app } from 'electron'
import type { UpdateInfo } from '../shared/types'
import {
  RELEASES_URL,
  UPDATE_API,
  UPDATE_REPO,
  compareVersions,
  latestReleaseInfo
} from './version'

export { RELEASES_URL, UPDATE_API, UPDATE_REPO }

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  const empty: UpdateInfo = {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    name: '',
    url: '',
    sha256Url: '',
    sourceUrl: RELEASES_URL
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(`${UPDATE_API}/repos/${UPDATE_REPO}/releases?per_page=30`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'SPATE',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      signal: controller.signal
    })
    if (!res.ok) throw new Error(`GitHub API returned HTTP ${res.status}`)
    const releases = (await res.json()) as unknown[]
    const latest = latestReleaseInfo(releases)
    if (!latest) return empty

    return {
      currentVersion,
      latestVersion: latest.tag,
      hasUpdate: compareVersions(latest.tag, currentVersion) > 0,
      name: latest.name,
      url: latest.url,
      sha256Url: latest.sha256Url,
      sourceUrl: latest.sourceUrl
    }
  } finally {
    clearTimeout(timer)
  }
}
