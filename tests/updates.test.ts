import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0' }
}))

import { checkForUpdates } from '../src/main/updates'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('checkForUpdates', () => {
  it('rejects when the network request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      })
    )
    await expect(checkForUpdates()).rejects.toThrow('offline')
  })

  it('rejects on an API error instead of claiming the app is up to date', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503 }) as unknown as Response)
    )
    await expect(checkForUpdates()).rejects.toThrow('HTTP 503')
  })

  it('reports a newer trusted release and its assets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          ({
            ok: true,
            json: async () => [
              {
                tag_name: 'v2.0.0',
                name: 'SPATE 2.0.0',
                html_url: 'https://github.com/balnaimi/SPATE/releases/tag/v2.0.0',
                draft: false,
                prerelease: false,
                assets: [
                  {
                    name: 'spate-2.0.0.AppImage',
                    browser_download_url:
                      'https://github.com/balnaimi/SPATE/releases/download/v2.0.0/spate-2.0.0.AppImage'
                  },
                  {
                    name: 'spate-2.0.0.AppImage.sha256',
                    browser_download_url:
                      'https://github.com/balnaimi/SPATE/releases/download/v2.0.0/spate-2.0.0.AppImage.sha256'
                  }
                ]
              }
            ]
          }) as unknown as Response
      )
    )
    const info = await checkForUpdates()
    expect(info.hasUpdate).toBe(true)
    expect(info.latestVersion).toBe('2.0.0')
    expect(info.url).toContain('spate-2.0.0.AppImage')
    expect(info.sha256Url).toContain('spate-2.0.0.AppImage.sha256')
  })

  it('returns no update when the API has no published release', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          ({
            ok: true,
            json: async () => []
          }) as unknown as Response
      )
    )
    const info = await checkForUpdates()
    expect(info.hasUpdate).toBe(false)
    expect(info.latestVersion).toBe('1.0.0')
  })
})
