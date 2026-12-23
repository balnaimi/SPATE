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
