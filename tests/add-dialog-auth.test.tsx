// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import AddDownloadDialog from '../src/renderer/src/components/AddDownloadDialog'
import i18n from '../src/renderer/src/i18n'
import type { DownloadsApi } from '../src/renderer/src/downloads'
import type { Api } from '../src/preload/index'
import type { Settings } from '../src/shared/types'

const settings: Settings = {
  settingsVersion: 2,
  language: 'en',
  downloadDir: '/downloads',
  maxConcurrentDownloads: 3,
  maxConnectionsPerServer: 4,
  split: 4,
  minSplitSize: '5M',
  maxTries: 5,
  retryWait: 3,
  timeout: 60,
  connectTimeout: 60,
  speedLimitDownload: 0,
  speedLimitUpload: 0,
  seedTime: 0,
  seedRatio: 1,
  notifications: true,
  minimizeToTray: false,
  startMinimized: false,
  clipboardWatch: true,
  watchFolder: '',
  watchFolderCategory: '',
  proxy: '',
  proxyUser: '',
  proxyPass: '',
  noProxy: '',
  userAgent: '',
  categories: [],
  scheduler: [],
  rpcPort: 0,
  rpcSecret: 'secret'
}

let addUrls: Mock<(urls: string[], options?: Record<string, unknown>) => Promise<unknown>>
let onAdded: Mock<(count: number) => void>
let onClose: Mock<() => void>
let chooseKeyFile: Mock<() => Promise<string | null>>

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

beforeEach(() => {
  addUrls = vi.fn(async () => 'gid')
  onAdded = vi.fn()
  onClose = vi.fn()
  chooseKeyFile = vi.fn(async () => '/home/u/.ssh/id_ed25519')
  Object.defineProperty(window, 'api', {
    configurable: true,
    writable: true,
    value: {
      probe: {
        connections: vi.fn(async () => ({
          supportsRanges: true,
          status: 200,
          acceptRanges: 'bytes',
          error: null
        }))
      },
      download: {
        preflight: vi.fn(async () => ({ checked: false, files: [] }))
      },
      dialog: { chooseKeyFile }
    } as unknown as Api
  })
})

afterEach(() => {
  cleanup()
})

describe('AddDownloadDialog authentication fields', () => {
  it('passes per-download speed limits in bytes per second', async () => {
    const downloads = {
      addUrls,
      addTorrentFile: vi.fn(async () => 'gid'),
      addMetalinkFile: vi.fn(async () => 'gid')
    } as unknown as DownloadsApi
    render(
      <AddDownloadDialog
        settings={settings}
        downloads={downloads}
        engineReady
        initialUrls="https://example.com/file.bin"
        onClose={onClose}
        onAdded={onAdded}
      />
    )

    fireEvent.change(screen.getByLabelText('Download limit (KB/s)'), {
      target: { value: '256' }
    })
    fireEvent.change(screen.getByLabelText('Upload limit (KB/s)'), { target: { value: '64' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start download' }))

    await waitFor(() => expect(addUrls).toHaveBeenCalled())
    const [, options] = addUrls.mock.calls[0] as [string[], Record<string, string>]
    expect(options['max-download-limit']).toBe(String(256 * 1024))
    expect(options['max-upload-limit']).toBe(String(64 * 1024))
  })

  it('passes credentials and the SFTP key to aria2', async () => {
    const downloads = { addUrls } as unknown as DownloadsApi
    render(
      <AddDownloadDialog
        settings={settings}
        downloads={downloads}
        engineReady
        initialUrls="https://example.com/file.bin"
        onClose={onClose}
        onAdded={onAdded}
      />
    )

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 's3cret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Choose key' }))
    await waitFor(() =>
      expect((screen.getByLabelText('SFTP private key') as HTMLInputElement).value).toBe(
        '/home/u/.ssh/id_ed25519'
      )
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start download' }))
    await waitFor(() => expect(addUrls).toHaveBeenCalled())
    const [urls, options] = addUrls.mock.calls[0] as [string[], Record<string, string>]
    expect(urls).toEqual(['https://example.com/file.bin'])
    expect(options['http-user']).toBe('alice')
    expect(options['http-passwd']).toBe('s3cret')
    expect(options['ftp-user']).toBe('alice')
    expect(options['ftp-passwd']).toBe('s3cret')
    expect(options['private-key']).toBe('/home/u/.ssh/id_ed25519')
    expect(onAdded).toHaveBeenCalledWith(1)
    expect(onClose).toHaveBeenCalled()
  })
})
