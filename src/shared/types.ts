export type Language = 'ar' | 'en'

export type ThemePreference = 'system' | 'light' | 'dark'

export interface Category {
  id: string
  dir: string
  extensions: string[]
}

export interface SchedulerRule {
  id: string
  enabled: boolean
  from: string
  to: string
  speedLimitDownload: number
  speedLimitUpload: number
}

export interface Settings {
  settingsVersion?: number
  language?: Language
  downloadDir: string
  maxConcurrentDownloads: number
  maxConnectionsPerServer: number
  split: number
  minSplitSize: string
  maxTries: number
  retryWait: number
  timeout: number
  connectTimeout: number
  speedLimitDownload: number
  speedLimitUpload: number
  seedTime: number
  seedRatio: number
  notifications: boolean
  minimizeToTray: boolean
  startMinimized: boolean
  clipboardWatch: boolean
  watchFolder: string
  watchFolderCategory: string
  proxy: string
  proxyUser: string
  proxyPass: string
  noProxy: string
  userAgent: string
  categories: Category[]
  scheduler: SchedulerRule[]
  rpcPort: number
  rpcSecret: string
}

export interface AppState {
  settings: Settings
  version: string
  /** False when this desktop has no status-notifier tray host. */
  trayAvailable: boolean
}

export interface UpdateInfo {
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  name: string
  /** Direct AppImage download URL; empty when no trusted asset was published. */
  url: string
  /** Checksum file for the AppImage, when published. */
  sha256Url: string
  sourceUrl: string
}

export type UpdateDownloadPhase =
  'checksum' | 'downloading' | 'verifying' | 'done' | 'error' | 'cancelled'

export interface UpdateDownloadState {
  version: string
  phase: UpdateDownloadPhase
  received: number
  total: number
  percent: number
  fileName?: string
  path?: string
  error?: string
  alreadyDownloaded?: boolean
}

export interface UpdateDownloadResult {
  ok: boolean
  path?: string
  fileName?: string
  alreadyDownloaded?: boolean
  error?: string
}

export interface BtInfo {
  info?: { name?: string }
  infoHash?: string
}

export interface FileInfo {
  index?: string | number
  path?: string
  length?: string
  completedLength?: string
  selected?: string | boolean
  uris?: Array<{ uri?: string; status?: string }>
}

export interface DownloadItem {
  gid: string
  status: string
  totalLength: string | number
  completedLength: string | number
  downloadSpeed: string | number
  uploadSpeed: string | number
  files?: FileInfo[]
  bittorrent?: BtInfo
  dir?: string
  connections?: string | number
  numSeeders?: string | number
  errorCode?: string | number
  errorMessage?: string
  infoHash?: string
  followedBy?: string[]
  following?: string
  /** Present on BitTorrent status objects while seeding. */
  seeder?: string | boolean
}

export interface GlobalStat {
  downloadSpeed: string | number
  uploadSpeed: string | number
  numActive: string | number
  numWaiting: string | number
  numStopped: string | number
}

export interface ProbeResult {
  supportsRanges: boolean
  status: number
  acceptRanges: string | null
  error: string | null
}
