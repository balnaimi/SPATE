export type FileKind = 'video' | 'audio' | 'archive' | 'software' | 'document' | 'image' | 'file'

const KIND_BY_EXTENSION: Record<string, FileKind> = {}

function register(kind: FileKind, extensions: string[]): void {
  for (const extension of extensions) KIND_BY_EXTENSION[extension] = kind
}

register('video', ['mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v', 'flv', 'wmv', 'mpg', 'mpeg'])
register('audio', ['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'opus', 'wma'])
register('archive', ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'zst'])
register('software', ['exe', 'msi', 'deb', 'rpm', 'appimage', 'dmg', 'pkg', 'apk'])
register('document', ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'epub', 'md'])
register('image', ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'bmp', 'avif'])

/** Pick an icon family for a download name without trusting the extension blindly. */
export function fileKind(name: string): FileKind {
  const dot = name.lastIndexOf('.')
  if (dot < 0) return 'file'
  const extension = name.slice(dot + 1).toLowerCase()
  return KIND_BY_EXTENSION[extension] ?? 'file'
}

export function getErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const marker = message.lastIndexOf('Error: ')
  return marker >= 0 ? message.slice(marker + 'Error: '.length) : message
}

export function formatBytes(value: number | string): string {
  const bytes = Number(value) || 0
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const scaled = bytes / Math.pow(1024, index)
  return `${scaled.toFixed(scaled >= 100 || index === 0 ? 0 : 1)} ${units[index]}`
}

export function formatSpeed(value: number | string): string {
  return `${formatBytes(value)}/s`
}

export function formatEta(
  total: number | string,
  completed: number | string,
  speed: number | string
): string {
  const bytesPerSecond = Number(speed) || 0
  if (bytesPerSecond <= 0) return '—'
  const remaining = (Number(total) || 0) - (Number(completed) || 0)
  if (remaining <= 0) return '—'
  const seconds = Math.ceil(remaining / bytesPerSecond)
  if (seconds > 86400 * 99) return '99d+'
  if (seconds > 86400) return `${Math.floor(seconds / 86400)}d`
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${rest}s`
  return `${rest}s`
}

export function percent(progress: number): string {
  const value = Math.min(100, (Number(progress) || 0) * 100)
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

export function joinPath(dir: string, segment: string): string {
  if (!segment) return dir
  return `${dir.replace(/[\\/]+$/, '')}/${segment.replace(/^[\\/]+/, '')}`
}
