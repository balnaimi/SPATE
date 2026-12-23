// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest'
import type { Mock } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import DownloadRow from '../src/renderer/src/components/DownloadRow'
import type { DownloadsApi, NormalizedItem } from '../src/renderer/src/downloads'
import i18n from '../src/renderer/src/i18n'
import type { Api } from '../src/preload/index'
import type { ToastKind } from '../src/renderer/src/components/Toast'

const baseItem: NormalizedItem = {
  gid: 'row-1',
  status: 'active',
  name: 'movie.mkv',
  progress: 0.25,
  totalLength: 1000,
  completedLength: 250,
  downloadSpeed: 100,
  uploadSpeed: 0,
  connections: 2,
  numSeeders: 0,
  errorCode: 0,
  errorMessage: '',
  dir: '/downloads',
  files: [{ path: '/downloads/movie.mkv' }],
  isTorrent: false,
  isMagnet: false,
  host: 'example.com',
  isMetadata: false,
  isSeeding: false
}

let downloads: DownloadsApi
let notify: Mock<(message: string, kind?: ToastKind) => void>
let deleteFile: ReturnType<typeof vi.fn>

function installDownloads(): void {
  downloads = {
    remove: vi.fn(async () => ({ ok: true })),
    retry: vi.fn(async () => ({ ok: true })),
    replaceAndRetry: vi.fn(async () => ({ ok: true })),
    pause: vi.fn(async () => ({ ok: true })),
    resume: vi.fn(async () => ({ ok: true })),
    pauseAll: vi.fn(async () => ({ ok: true })),
    resumeAll: vi.fn(async () => ({ ok: true })),
    reveal: vi.fn(async () => ({ ok: true })),
    clearFinished: vi.fn(async () => ({ ok: true })),
    refresh: vi.fn(async () => {}),
    addUrls: vi.fn(),
    addTorrentFile: vi.fn(),
    addMetalinkFile: vi.fn(),
    getFiles: vi.fn(async () => []),
    selectFiles: vi.fn(async () => ({ ok: true })),
    active: [],
    waiting: [],
    completed: [],
    failed: [],
    globalStat: {
      downloadSpeed: 0,
      uploadSpeed: 0,
      numActive: 0,
      numWaiting: 0,
      numStopped: 0
    },
    error: null
  } as unknown as DownloadsApi
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

beforeEach(() => {
  installDownloads()
  notify = vi.fn()
  deleteFile = vi.fn(async () => ({ ok: true }))
  Object.defineProperty(window, 'api', {
    configurable: true,
    writable: true,
    value: { download: { remove: deleteFile } } as unknown as Api
  })
})

afterEach(() => {
  cleanup()
})

function renderRow(item: NormalizedItem = baseItem): void {
  render(<DownloadRow item={item} downloads={downloads} disabled={false} notify={notify} />)
}

describe('DownloadRow removal', () => {
  it('asks before removing an active download with partial data', async () => {
    renderRow()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Remove active download?')).toBeTruthy()
    expect(downloads.remove).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Remove from list' }))
    await waitFor(() => expect(downloads.remove).toHaveBeenCalledWith('row-1'))
    expect(deleteFile).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('can delete the partial files from the confirmation dialog', async () => {
    renderRow()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete files too' }))

    await waitFor(() => expect(downloads.remove).toHaveBeenCalledWith('row-1'))
    await waitFor(() => expect(deleteFile).toHaveBeenCalledWith('/downloads', 'movie.mkv'))
    expect(notify).toHaveBeenCalledWith('Deleted the partial files.', 'success')
  })

  it('removes a completed download without a confirmation', async () => {
    renderRow({ ...baseItem, status: 'complete', progress: 1, completedLength: 1000 })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(downloads.remove).toHaveBeenCalledWith('row-1'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('DownloadRow torrent files', () => {
  const torrentItem: NormalizedItem = {
    ...baseItem,
    gid: 'row-torrent',
    name: 'pack',
    isTorrent: true,
    files: [
      { path: '/downloads/pack/a.bin', length: '10', selected: 'true' },
      { path: '/downloads/pack/b.bin', length: '20', selected: 'true' }
    ]
  }

  it('loads the file list and applies a new selection', async () => {
    downloads.getFiles = vi.fn(async () => [
      { index: '1', path: '/downloads/pack/a.bin', length: '10', selected: 'true' },
      { index: '2', path: '/downloads/pack/b.bin', length: '20', selected: 'true' }
    ])
    downloads.selectFiles = vi.fn(async () => ({ ok: true })) as DownloadsApi['selectFiles']
    renderRow(torrentItem)

    fireEvent.click(screen.getByRole('button', { name: 'Select files' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
    await waitFor(() => expect(downloads.getFiles).toHaveBeenCalledWith('row-torrent'))

    const second = screen.getByRole('checkbox', { name: 'pack/b.bin' })
    expect((second as HTMLInputElement).checked).toBe(true)
    fireEvent.click(second)
    fireEvent.click(screen.getByRole('button', { name: 'Apply selection' }))

    await waitFor(() => expect(downloads.selectFiles).toHaveBeenCalledWith('row-torrent', [1]))
    expect(notify).toHaveBeenCalledWith('Torrent file selection updated.', 'success')
  })
})
