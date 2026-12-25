import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppState,
  Settings,
  UpdateInfo,
  UpdateDownloadResult,
  ProbeResult
} from '../shared/types'

const EVENTS = [
  'aria2:event',
  'aria2:ready',
  'aria2:exit',
  'update:result',
  'update:progress',
  'clipboard:url',
  'app:error',
  'app:notice'
]

const api = {
  getVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  getState: (): Promise<AppState> => ipcRenderer.invoke('app:getState'),

  engine: {
    restart: (): Promise<{ ready: boolean }> => ipcRenderer.invoke('engine:restart')
  },

  settings: {
    get: (key?: keyof Settings): Promise<Settings | unknown> =>
      ipcRenderer.invoke('settings:get', key),
    set: (key: string | Partial<Settings>, value?: unknown): Promise<Settings> =>
      ipcRenderer.invoke('settings:set', key, value),
    reset: (): Promise<Settings> => ipcRenderer.invoke('settings:reset'),
    setDirty: (dirty: boolean): Promise<void> => ipcRenderer.invoke('settings:setDirty', dirty)
  },

  rpc: {
    call: (method: string, params?: unknown[]): Promise<unknown> =>
      ipcRenderer.invoke('rpc:call', method, params),
    addTorrent: (filePath: string, options?: Record<string, unknown>): Promise<unknown> =>
      ipcRenderer.invoke('torrent:add', filePath, options),
    addMetalink: (filePath: string, options?: Record<string, unknown>): Promise<unknown> =>
      ipcRenderer.invoke('metalink:add', filePath, options)
  },

  update: {
    check: (): Promise<UpdateInfo> => ipcRenderer.invoke('update:check'),
    download: (info: UpdateInfo): Promise<UpdateDownloadResult> =>
      ipcRenderer.invoke('update:download', info),
    cancel: (): Promise<boolean> => ipcRenderer.invoke('update:cancel'),
    reveal: (): Promise<boolean> => ipcRenderer.invoke('update:reveal')
  },

  probe: {
    connections: (url: string): Promise<ProbeResult> => ipcRenderer.invoke('probe:connections', url)
  },

  download: {
    preflight: (
      dir: string,
      entries: Array<{ name: string; length?: number }>
    ): Promise<{
      checked: boolean
      files: Array<{
        name: string
        state: 'missing' | 'complete' | 'partial' | 'stalled'
        size: number
      }>
    }> => ipcRenderer.invoke('download:preflight', dir, entries),
    remove: (dir: string, filename: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('download:remove', dir, filename)
  },

  torrent: {
    inspect: (source: {
      url?: string
      path?: string
    }): Promise<
      | { ok: true; name: string; files: Array<{ path: string; length: number }> }
      | { ok: false; error: string }
    > => ipcRenderer.invoke('torrent:inspect', source)
  },

  clipboard: {
    write: (text: string): Promise<boolean> => ipcRenderer.invoke('clipboard:write', text),
    read: (): Promise<string> => ipcRenderer.invoke('clipboard:read')
  },

  log: {
    tail: (
      lines?: number
    ): Promise<{
      path: string | null
      size: number
      limit: number
      text: string
    }> => ipcRenderer.invoke('log:tail', lines),
    clear: (): Promise<boolean> => ipcRenderer.invoke('log:clear'),
    reveal: (): Promise<boolean> => ipcRenderer.invoke('log:reveal')
  },

  shell: {
    openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke('shell:openExternal', url),
    openPath: (p: string): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('shell:openPath', p),
    showItem: (p: string): Promise<boolean> => ipcRenderer.invoke('shell:showItem', p)
  },

  dialog: {
    chooseDirectory: (): Promise<string | null> => ipcRenderer.invoke('dialog:chooseDirectory'),
    chooseFiles: (filters?: Array<{ name: string; extensions: string[] }>): Promise<string[]> =>
      ipcRenderer.invoke('dialog:chooseFiles', filters),
    chooseKeyFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:chooseKeyFile')
  },

  on: (channel: string, cb: (payload: unknown) => void): (() => void) => {
    if (!EVENTS.includes(channel)) return () => {}
    const listener = (_e: unknown, payload: unknown): void => cb(payload)
    ipcRenderer.on(channel, listener)
    return () => {
      ipcRenderer.removeListener(channel, listener)
    }
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
