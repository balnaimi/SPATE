import { describe, it, expect } from 'vitest'
import {
  RELEASES_URL,
  compareVersions,
  isTrustedAssetUrl,
  isTrustedPageUrl,
  latestReleaseInfo,
  trustedUpdateAssets,
  selectReleaseAssets
} from '../src/main/version'

const GOOD_ASSET = 'https://github.com/balnaimi/SPATE/releases/download/v1.2.0/spate-1.2.0.AppImage'

describe('compareVersions', () => {
  it('orders semantic versions', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBe(1)
    expect(compareVersions('1.2.0', '1.2.1')).toBe(-1)
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0)
    expect(compareVersions('v1.2.0', '1.2.0')).toBe(0)
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1)
  })
})

describe('isTrustedAssetUrl', () => {
  it('accepts only our own release download paths', () => {
    expect(isTrustedAssetUrl(GOOD_ASSET)).toBe(true)
    for (const bad of [
      'https://evil.example/spate-1.2.0.AppImage',
      'https://github.com/other/repo/releases/download/v1/spate-1.2.0.AppImage',
      'http://github.com/balnaimi/SPATE/releases/download/v1/x.AppImage',
      'https://github.com/balnaimi/SPATE/releases',
      '',
      null,
      42
    ]) {
      expect(isTrustedAssetUrl(bad)).toBe(false)
    }
  })

  it('accepts only our own repository pages', () => {
    expect(isTrustedPageUrl('https://github.com/balnaimi/SPATE/releases/tag/v1.2.0')).toBe(true)
    expect(isTrustedPageUrl('https://evil.example/balnaimi/SPATE')).toBe(false)
    expect(isTrustedPageUrl('https://github.com/other/repo')).toBe(false)
  })
})

describe('selectReleaseAssets', () => {
  it('picks the AppImage and checksum by exact asset name', () => {
    const picked = selectReleaseAssets(
      [
        { name: 'something-else.txt', browser_download_url: GOOD_ASSET },
        { name: 'spate-1.2.0.AppImage', browser_download_url: GOOD_ASSET },
        { name: 'spate-1.2.0.AppImage.sha256', browser_download_url: GOOD_ASSET + '.sha256' }
      ],
      '1.2.0'
    )
    expect(picked.url).toBe(GOOD_ASSET)
    expect(picked.sha256Url).toBe(GOOD_ASSET + '.sha256')
  })

  it('refuses an asset hosted somewhere else', () => {
    const picked = selectReleaseAssets(
      [
        {
          name: 'spate-1.2.0.AppImage',
          browser_download_url: 'https://evil.example/spate-1.2.0.AppImage'
        }
      ],
      '1.2.0'
    )
    expect(picked.url).toBe('')
  })
})

describe('latestReleaseInfo', () => {
  it('picks the highest non-draft non-prerelease release', () => {
    const releases = [
      {
        tag_name: 'v1.0.0',
        draft: false,
        prerelease: false,
        html_url: 'https://github.com/balnaimi/SPATE/releases/tag/v1.0.0',
        assets: []
      },
      {
        tag_name: 'v1.2.0',
        draft: false,
        prerelease: false,
        html_url: 'https://github.com/balnaimi/SPATE/releases/tag/v1.2.0',
        assets: [{ name: 'spate-1.2.0.AppImage', browser_download_url: GOOD_ASSET }]
      },
      {
        tag_name: 'v2.0.0-beta',
        draft: false,
        prerelease: true,
        html_url: 'https://github.com/balnaimi/SPATE/releases/tag/v2.0.0-beta',
        assets: []
      }
    ]
    const info = latestReleaseInfo(releases)
    expect(info?.tag).toBe('1.2.0')
    expect(info?.url).toBe(GOOD_ASSET)
  })

  it('ignores download links that point off-host', () => {
    const info = latestReleaseInfo([
      {
        tag_name: 'v3.0.0',
        html_url: 'https://evil.example/x',
        assets: [
          {
            name: 'spate-3.0.0.AppImage',
            browser_download_url: 'https://evil.example/a.AppImage'
          }
        ]
      }
    ])
    expect(info?.tag).toBe('3.0.0')
    expect(info?.url).toBe('')
    expect(info?.sourceUrl).toBe(RELEASES_URL)
  })

  it('keeps a trusted release page link', () => {
    const info = latestReleaseInfo([
      {
        tag_name: 'v1.0.1',
        html_url: 'https://github.com/balnaimi/SPATE/releases/tag/v1.0.1',
        assets: []
      }
    ])
    expect(info?.sourceUrl).toBe('https://github.com/balnaimi/SPATE/releases/tag/v1.0.1')
  })
})

describe('trustedUpdateAssets', () => {
  const sha = GOOD_ASSET + '.sha256'

  it('accepts the exact AppImage and checksum paths for the advertised version', () => {
    expect(trustedUpdateAssets('1.2.0', GOOD_ASSET, sha)).toBe(true)
    expect(
      trustedUpdateAssets(
        '1.2.0',
        'https://github.com/balnaimi/SPATE/releases/download/1.2.0/spate-1.2.0.AppImage',
        'https://github.com/balnaimi/SPATE/releases/download/1.2.0/spate-1.2.0.AppImage.sha256'
      )
    ).toBe(true)
  })

  it('rejects a version/asset mismatch or another repository', () => {
    expect(trustedUpdateAssets('1.3.0', GOOD_ASSET, sha)).toBe(false)
    expect(
      trustedUpdateAssets(
        '1.2.0',
        'https://github.com/other/repo/releases/download/v1.2.0/spate-1.2.0.AppImage',
        'https://github.com/other/repo/releases/download/v1.2.0/spate-1.2.0.AppImage.sha256'
      )
    ).toBe(false)
    expect(trustedUpdateAssets('1.2.0', GOOD_ASSET, GOOD_ASSET)).toBe(false)
  })

  it('rejects unsafe version strings and non-asset URLs', () => {
    expect(trustedUpdateAssets('../1.2.0', GOOD_ASSET, sha)).toBe(false)
    expect(trustedUpdateAssets('1.2.0', 'https://github.com/balnaimi/SPATE/releases', sha)).toBe(
      false
    )
  })
})
