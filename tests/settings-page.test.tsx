// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mock } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import SettingsPage from '../src/renderer/src/components/SettingsPage'
import i18n from '../src/renderer/src/i18n'
import type { AppState, Settings } from '../src/shared/types'
import type { Api } from '../src/preload/index'
import type { ToastKind } from '../src/renderer/src/components/Toast'

const baseSettings: Settings = {
  settingsVersion: 2,
  language: 'en',
  downloadDir: '/home/u/Downloads/SPATE',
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
  minimizeToTray: true,
  startMinimized: true,
  clipboardWatch: true,
  watchFolder: '',
  watchFolderCategory: '',
  proxy: '',
  proxyUser: '',
  proxyPass: '',
  noProxy: '',
  userAgent: '',
  categories: [
    { id: 'video', dir: 'Video', extensions: ['mp4'] },
    { id: 'audio', dir: 'Audio', extensions: ['mp3'] }
  ],
  scheduler: [],
  rpcPort: 0,
  rpcSecret: 'secret'
}

let settingsSet: ReturnType<typeof vi.fn>
let onDirtyChange: Mock<(dirty: boolean) => void>
let onShowGuide: Mock<() => void>
let notify: Mock<(message: string, kind?: ToastKind) => void>

function state(trayAvailable: boolean): AppState {
  return { settings: baseSettings, version: '1.1.0', trayAvailable }
}

function renderPage(trayAvailable = true): void {
  render(
    <SettingsPage
      state={state(trayAvailable)}
      onChanged={vi.fn(async () => {})}
      onCheckUpdates={vi.fn()}
      checkingUpdate={false}
      onShowLog={vi.fn()}
      onShowGuide={onShowGuide}
      onDirtyChange={onDirtyChange}
      notify={notify}
    />
  )
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

beforeEach(() => {
  onDirtyChange = vi.fn()
  onShowGuide = vi.fn()
  notify = vi.fn()
  settingsSet = vi.fn(async (patch: Partial<Settings>) => ({ ...baseSettings, ...patch }))
  Object.defineProperty(window, 'api', {
    configurable: true,
    writable: true,
    value: {
      settings: { set: settingsSet },
      rpc: { call: vi.fn(async () => ({ version: '1.37.0' })) }
    } as unknown as Api
  })
})

afterEach(() => {
  cleanup()
})

describe('SettingsPage categories and tray fallback', () => {
  it('saves an edited category folder through the settings API', async () => {
    renderPage()
    const input = screen.getByLabelText('Video') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Movies' } })

    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(true))
    const save = screen.getByRole('button', { name: 'Save changes' })
    fireEvent.click(save)

    await waitFor(() => expect(settingsSet).toHaveBeenCalled())
    const saved = settingsSet.mock.calls[0][0] as Partial<Settings>
    expect(saved.categories).toEqual([
      { id: 'video', dir: 'Movies', extensions: ['mp4'] },
      { id: 'audio', dir: 'Audio', extensions: ['mp3'] }
    ])
  })

  it('rejects a category folder with a path separator', async () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('Video'), { target: { value: '../Movies' } })
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(true))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        'Category folders must be a single folder name, with no slashes.',
        'error'
      )
    )
    expect(settingsSet).not.toHaveBeenCalled()
  })

  it('saves proxy and User-Agent values from the Network tab', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Network' }))
    fireEvent.change(screen.getByLabelText('Proxy URL'), {
      target: { value: 'http://127.0.0.1:8080' }
    })
    fireEvent.change(screen.getByLabelText('Proxy username'), { target: { value: 'alice' } })
    fireEvent.change(screen.getByLabelText('Proxy password'), { target: { value: 'secret' } })
    fireEvent.change(screen.getByLabelText('User-Agent'), { target: { value: 'SPATE test' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(settingsSet).toHaveBeenCalled())
    const saved = settingsSet.mock.calls[0][0] as Partial<Settings>
    expect(saved.proxy).toBe('http://127.0.0.1:8080')
    expect(saved.proxyUser).toBe('alice')
    expect(saved.proxyPass).toBe('secret')
    expect(saved.userAgent).toBe('SPATE test')
  })

  it('refuses credentials inside the proxy URL', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Network' }))
    fireEvent.change(screen.getByLabelText('Proxy URL'), {
      target: { value: 'http://alice:secret@127.0.0.1:8080' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        'Put proxy credentials in the username and password fields, not in the URL.',
        'error'
      )
    )
    expect(settingsSet).not.toHaveBeenCalled()
  })

  it('saves a fractional seed ratio from the Speed tab', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Speed' }))
    fireEvent.change(screen.getByLabelText('Seed ratio limit'), { target: { value: '1.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(settingsSet).toHaveBeenCalled())
    const saved = settingsSet.mock.calls[0][0] as Partial<Settings>
    expect(saved.seedRatio).toBe(1.5)
  })

  it('opens the in-app guide from the About tab', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'About' }))
    await screen.findByRole('heading', { name: 'About SPATE' })
    fireEvent.click(screen.getByRole('button', { name: 'User guide' }))
    expect(onShowGuide).toHaveBeenCalledTimes(1)
  })

  it('disables tray-only settings when no tray is available', () => {
    renderPage(false)
    const minimize = screen.getByLabelText('Keep running in the tray') as HTMLInputElement
    const startHidden = screen.getByLabelText('Start minimized') as HTMLInputElement
    expect(minimize.disabled).toBe(true)
    expect(startHidden.disabled).toBe(true)
    expect(
      screen.getAllByText(
        'No system tray is available on this desktop. The window will stay visible when closed, and SPATE cannot start hidden.'
      ).length
    ).toBeGreaterThan(0)
  })

  it('keeps tray-only settings enabled when a tray is available', () => {
    renderPage(true)
    const minimize = screen.getByLabelText('Keep running in the tray') as HTMLInputElement
    const startHidden = screen.getByLabelText('Start minimized') as HTMLInputElement
    expect(minimize.disabled).toBe(false)
    expect(startHidden.disabled).toBe(false)
  })
})
