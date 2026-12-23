import fs from 'node:fs'
import path from 'node:path'

/** Keep the live log at this size and roll one previous copy aside. */
export const MAX_LOG_BYTES = 1024 * 1024
const TAIL_BYTES = 256 * 1024

let logFile: string | null = null

/** Point the logger at the app data directory (called once during boot). */
export function initLogger(dir: string): void {
  logFile = path.join(dir, 'spate.log')
}

export function currentLogFile(): string | null {
  return logFile
}

/**
 * Roll the file aside once the incoming line would push it past the cap, so the
 * live log is never larger than `MAX_LOG_BYTES` and the `.1` copy never is
 * either — the two files together stay under twice that.
 */
function rotateIfNeeded(incomingBytes: number): void {
  if (!logFile) return
  try {
    const st = fs.statSync(logFile)
    if (st.size + incomingBytes <= MAX_LOG_BYTES) return
    fs.rmSync(logFile + '.1', { force: true })
    fs.renameSync(logFile, logFile + '.1')
  } catch {
    /* no file yet, nothing to rotate */
  }
}

/**
 * Append one line to the diagnostic log.
 *
 * Everything the app and the engine report lands here so a user can hand over
 * (or read) what actually happened. Logging must never take the app down, so
 * every failure is swallowed.
 */
export function log(scope: string, message: unknown): void {
  const rawText = message instanceof Error ? (message.stack ?? message.message) : String(message)
  const text = redactSecrets(rawText)
  const line = `${new Date().toISOString()} [${scope}] ${text.replace(/\s+$/, '')}\n`
  if (!logFile) {
    // Before boot finishes there is nowhere to write; keep it on stderr.
    process.stderr.write(line)
    return
  }
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true })
    rotateIfNeeded(Buffer.byteLength(line))
    fs.appendFileSync(logFile, line, { mode: 0o600 })
  } catch {
    /* ignore */
  }
}

/**
 * Remove credentials from text that is about to be logged. This covers URL
 * userinfo, aria2's credential options, and command-line style values.
 */
export function redactSecrets(text: string): string {
  return String(text)
    .replace(/\b((?:https?|ftp|sftp):\/\/)[^\s/@]+@/gi, '$1***@')
    .replace(
      /("(?:http-passwd|ftp-passwd|sftp-passwd|private-key)"\s*:\s*")[^"]*(")/gi,
      '$1[redacted]$2'
    )
    .replace(/(--(?:http-passwd|ftp-passwd|sftp-passwd|private-key)=)\S+/gi, '$1[redacted]')
    .replace(
      /("(?:all-proxy|http-proxy|https-proxy|ftp-proxy)-(?:user|passwd)"\s*:\s*")[^"]*(")/gi,
      '$1[redacted]$2'
    )
    .replace(
      /(--(?:all-proxy|http-proxy|https-proxy|ftp-proxy)-(?:user|passwd)=)\S+/gi,
      '$1[redacted]'
    )
}

/** The last part of the log, for the in-app viewer. */
export function readLog(maxLines = 500): string {
  if (!logFile) return ''
  try {
    const st = fs.statSync(logFile)
    const start = Math.max(0, st.size - TAIL_BYTES)
    const fd = fs.openSync(logFile, 'r')
    try {
      const buf = Buffer.alloc(Math.min(TAIL_BYTES, st.size - start))
      fs.readSync(fd, buf, 0, buf.length, start)
      const lines = buf.toString('utf8').split('\n')
      // Files end with a newline, so the last element is an empty string.
      if (lines.length && lines[lines.length - 1] === '') lines.pop()
      return lines.slice(-maxLines).join('\n')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

export interface LogInfo {
  path: string | null
  /** Current size of the live log in bytes. */
  size: number
  /** Size at which it is rotated (the previous copy is kept as `.1`). */
  limit: number
}

/** Size and limits of the log, for the in-app viewer. */
export function logInfo(): LogInfo {
  if (!logFile) return { path: null, size: 0, limit: MAX_LOG_BYTES }
  try {
    return { path: logFile, size: fs.statSync(logFile).size, limit: MAX_LOG_BYTES }
  } catch {
    return { path: logFile, size: 0, limit: MAX_LOG_BYTES }
  }
}

/** Empty the live log (the previous copy is left alone). */
export function clearLog(): boolean {
  if (!logFile) return false
  try {
    fs.rmSync(logFile, { force: true })
    log('app', 'log cleared by the user')
    return true
  } catch {
    return false
  }
}

/** Path of the log file, if logging has been initialised. */
export function logPath(): string | null {
  return logFile
}
