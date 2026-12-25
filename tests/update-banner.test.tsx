// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import UpdateBanner from '../src/renderer/src/components/UpdateBanner'
import i18n from '../src/renderer/src/i18n'
import type { UpdateDownloadState, UpdateInfo } from '../src/shared/types'

const update: UpdateInfo = {
  currentVersion: '1.0.0',
  latestVersion: '2.0.0',
  hasUpdate: true,
  name: 'SPATE 2.0.0',
  url: 'https://github.com/balnaimi/SPATE/releases/download/v2.0.0/spate-2.0.0.AppImage',
  sha256Url:
    'https://github.com/balnaimi/SPATE/releases/download/v2.0.0/spate-2.0.0.AppImage.sha256',
  sourceUrl: 'https://github.com/balnaimi/SPATE/releases/tag/v2.0.0'
}

function state(overrides: Partial<UpdateDownloadState> = {}): UpdateDownloadState {
  return {
    version: '2.0.0',
    phase: 'downloading',
    received: 250,
    total: 1000,
    percent: 25,
    ...overrides
  }
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
})

function renderBanner(
  downloadState: UpdateDownloadState | null,
  handlers: {
    download?: () => void
    cancel?: () => void
    reveal?: () => void
    dismiss?: () => void
  } = {}
) {
  render(
    <UpdateBanner
      update={update}
      state={downloadState}
      onDownload={handlers.download ?? vi.fn()}
      onCancel={handlers.cancel ?? vi.fn()}
      onReveal={handlers.reveal ?? vi.fn()}
      onDismiss={handlers.dismiss ?? vi.fn()}
    />
  )
}

describe('UpdateBanner', () => {
  it('offers an in-app download from the available state', () => {
    const download = vi.fn()
    const dismiss = vi.fn()
    renderBanner(null, { download, dismiss })
    expect(screen.getByText('SPATE 2.0.0 is available')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(download).toHaveBeenCalledTimes(1)
    expect(dismiss).toHaveBeenCalledTimes(1)
  })

  it('shows determinate progress and can be cancelled', () => {
    const cancel = vi.fn()
    renderBanner(state(), { cancel })
    expect(screen.getByText('Downloading SPATE 2.0.0')).toBeTruthy()
    const bar = screen.getByRole('progressbar', { name: 'Update download progress' })
    expect(bar.getAttribute('aria-valuenow')).toBe('25')
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel download' }))
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('shows an indeterminate preparing state', () => {
    renderBanner(state({ phase: 'checksum', received: 0, total: 0, percent: 0 }))
    expect(screen.getByText('Preparing the update…')).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('opens the folder after a verified download', () => {
    const reveal = vi.fn()
    renderBanner(
      state({
        phase: 'done',
        received: 100,
        total: 100,
        percent: 100,
        fileName: 'spate-2.0.0.AppImage',
        path: '/home/user/Downloads/SPATE Updates/spate-2.0.0.AppImage'
      }),
      { reveal }
    )
    expect(screen.getByText('SPATE 2.0.0 is ready')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }))
    expect(reveal).toHaveBeenCalledTimes(1)
  })

  it('reports a failed download and offers a retry', () => {
    const download = vi.fn()
    renderBanner(state({ phase: 'error', error: 'network' }), { download })
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('Update download failed')).toBeTruthy()
    expect(screen.getByText(/Check your connection/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('uses the already-downloaded wording when the file is reused', () => {
    renderBanner(
      state({
        phase: 'done',
        alreadyDownloaded: true,
        percent: 100,
        path: '/home/user/Downloads/SPATE Updates/spate-2.0.0.AppImage'
      })
    )
    expect(screen.getByText('SPATE 2.0.0 is already downloaded')).toBeTruthy()
    expect(screen.getByText(/already in the folder/)).toBeTruthy()
  })
})
