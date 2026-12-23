import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import WebSocket from 'ws'
import type { SettingsStore } from './store'
import { log, redactSecrets } from './logger'
import { networkEngineArgs } from './network'

/**
 * Pull the download id out of an aria2 notification.
 *
 * Notifications arrive over the WebSocket as `params: [{ gid: "…" }]`, while
 * older/caller-driven listeners use a bare string. Reading them as strings
 * produced "[object Object]" and made every status lookup fail.
 */
export function notificationGid(params: unknown): string {
  const first = Array.isArray(params) ? params[0] : undefined
  if (typeof first === 'string') return first
  if (first && typeof first === 'object' && 'gid' in first) {
    return String((first as { gid?: unknown }).gid ?? '')
  }
  return ''
}

export interface Aria2StartInfo {
  port: number
}

/**
 * Environment facts the manager needs. Injected so this module never imports
 * `electron` and therefore stays unit-testable in plain Node.
 */
export interface Aria2Env {
  /** Packaged builds may only run the bundled engine. */
  isPackaged: boolean
  resourcesPath?: string
}

/** Default RPC timeout for ordinary commands (ms). */
const RPC_TIMEOUT = 5000
/** Timeout while waiting for the engine to answer a readiness ping (ms). */
const PING_TIMEOUT = 1000
/** How long to wait for the engine to appear after spawn (ms). */
const START_DEADLINE = 15000

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Never let the RPC secret reach the log. */
function redactArgs(args: string[]): string[] {
  return args.map((a) => (/^--rpc-secret=/.test(a) ? '--rpc-secret=***' : redactSecrets(a)))
}

/**
 * Aria2Manager: owns the aria2c child process and exposes a JSON-RPC client
 * (HTTP for commands + WebSocket for push events). Every RPC call is bounded by
 * a timeout so a wedged engine can never hang the app.
 */
export class Aria2Manager extends EventEmitter {
  private settings: SettingsStore
  private env: Aria2Env
  private proc: ChildProcess | null = null
  private ws: WebSocket | null = null
  private wsReconnect: ReturnType<typeof setTimeout> | null = null
  private secret: string
  private starting = false
  host = '127.0.0.1'
  port: number
  ready = false
  stopping = false
  lastError: string | null = null
  /** Last engine output lines, used to explain a failed start. */
  private engineTail: string[] = []
  private id = 0
  private wsListeners = new Map<string, Set<(params: unknown[]) => void>>()

  constructor(settings: SettingsStore, env: Aria2Env = { isPackaged: false }) {
    super()
    this.settings = settings
    this.env = env
    this.secret = settings.ensureSecret()
    this.port = settings.get('rpcPort') || 0
  }

  get endpointHttp(): string {
    return `http://${this.host}:${this.port}/jsonrpc`
  }

  get endpointWs(): string {
    return `ws://${this.host}:${this.port}/jsonrpc`
  }

  /* ------------------------------------------------------------ files */

  private dataFile(name: string): string {
    return path.join(path.dirname(this.settings.file), name)
  }

  private sessionFile(): string {
    return this.dataFile('aria2.session')
  }

  private pidFile(): string {
    return this.dataFile('aria2.pid')
  }

  private confFile(): string {
    return this.dataFile('aria2.conf')
  }

  /**
   * The RPC secret is passed through a 0600 config file instead of argv, so it
   * is not exposed to other local users via /proc/<pid>/cmdline.
   */
  private writeConfFile(): string {
    const file = this.confFile()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `rpc-secret=${this.secret}\n`, { mode: 0o600 })
    try {
      fs.chmodSync(file, 0o600)
    } catch {
      /* best effort */
    }
    return file
  }

  private writePidFile(pid: number): void {
    try {
      fs.writeFileSync(this.pidFile(), String(pid), { mode: 0o600 })
    } catch {
      /* best effort */
    }
  }

  private removePidFile(): void {
    try {
      fs.rmSync(this.pidFile(), { force: true })
    } catch {
      /* best effort */
    }
  }

  /* ---------------------------------------------------------- binary */

  /**
   * Packaged builds run only the bundled engine; dev builds may also use
   * ARIA2C_PATH or a system aria2c.
   */
  findBinary(): string | null {
    const candidates: string[] = []
    const resourcesPath = this.env.resourcesPath
    if (this.env.isPackaged) {
      if (resourcesPath) candidates.push(path.join(resourcesPath, 'aria2c'))
    } else {
      if (process.env.ARIA2C_PATH) candidates.push(process.env.ARIA2C_PATH)
      candidates.push(path.join(__dirname, '..', '..', 'resources', 'aria2c'))
      if (resourcesPath) candidates.push(path.join(resourcesPath, 'aria2c'))
    }
    for (const c of candidates) {
      try {
        const st = fs.statSync(c)
        if (!st.isFile()) continue
        if ((st.mode & 0o111) === 0) continue
        if ((st.mode & 0o002) !== 0) continue // never run a world-writable binary
        return c
      } catch {
        /* keep trying */
      }
    }
    if (!this.env.isPackaged) {
      try {
        const out = execFileSync('sh', ['-c', 'command -v aria2c || true'], {
          encoding: 'utf8'
        }).trim()
        if (out) return out.split('\n')[0]
      } catch {
        /* ignore */
      }
    }
    return null
  }

  /* ------------------------------------------------------------ port */

  private freePort(): Promise<number | null> {
    return new Promise((resolve) => {
      const srv = net.createServer()
      srv.unref()
      srv.on('error', () => resolve(null))
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address()
        const p = typeof addr === 'object' && addr ? addr.port : null
        srv.close(() => resolve(p))
      })
    })
  }

  private portFree(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const srv = net.createServer()
      srv.once('error', () => resolve(false))
      srv.once('listening', () => srv.close(() => resolve(true)))
      srv.listen(port, '127.0.0.1')
    })
  }

  /** Pick a port and re-verify it is actually bindable before handing it over. */
  private async pickPort(): Promise<number> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const p = await this.freePort()
      if (p && (await this.portFree(p))) return p
    }
    throw new Error('could not find a free RPC port')
  }

  /* ------------------------------------------------------------ args */

  private buildArgs(confFile: string | null): string[] {
    const s = this.settings.get()
    const dir = s.downloadDir || path.join(os.homedir(), 'Downloads')
    const sessionFile = this.sessionFile()
    const args = [
      '--enable-rpc',
      '--rpc-listen-all=false',
      `--rpc-listen-port=${this.port}`,
      ...(confFile ? [`--conf-path=${confFile}`] : [`--rpc-secret=${this.secret}`]),
      `--dir=${dir}`,
      '--continue=true',
      `--max-concurrent-downloads=${s.maxConcurrentDownloads || 3}`,
      `--max-connection-per-server=${s.maxConnectionsPerServer || 4}`,
      `--split=${s.split || 4}`,
      `--min-split-size=${s.minSplitSize || '5M'}`,
      `--max-tries=${s.maxTries || 5}`,
      `--retry-wait=${s.retryWait || 3}`,
      `--timeout=${s.timeout || 60}`,
      `--connect-timeout=${s.connectTimeout || 60}`,
      `--save-session=${sessionFile}`,
      `--input-file=${sessionFile}`,
      '--save-session-interval=10',
      '--auto-save-interval=10',
      '--bt-save-metadata=true',
      '--bt-max-open-files=256',
      // A torrent/metalink URL is a descriptor, not the download itself. Keep
      // it in memory and follow it immediately instead of leaving a separate
      // .torrent/.metalink file in the download folder.
      '--follow-torrent=mem',
      '--follow-metalink=mem',
      // seed-time=0 disables seeding; a positive value seeds that many minutes.
      `--seed-time=${s.seedTime > 0 ? s.seedTime : 0}`,
      `--seed-ratio=${Number.isFinite(s.seedRatio) ? s.seedRatio : 1}`,
      '--enable-color=false',
      '--console-log-level=notice',
      '--log-level=warn',
      '--file-allocation=none',
      '--allow-overwrite=false',
      '--auto-file-renaming=true',
      '--summary-interval=0'
    ]
    args.push(...networkEngineArgs(s))
    return args
  }

  /* ----------------------------------------------------------- start */

  private killProc(): void {
    const p = this.proc
    this.proc = null
    if (p && !p.killed) {
      try {
        p.kill('SIGTERM')
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        if (!p.killed) {
          try {
            p.kill('SIGKILL')
          } catch {
            /* ignore */
          }
        }
      }, 3000).unref?.()
    }
  }

  /**
   * Kill an engine left behind by a previous run that did not exit gracefully
   * (crash / SIGKILL). Without this the next start would run two engines on the
   * same directory and session file.
   */
  private killOrphan(): void {
    const file = this.pidFile()
    let pid: number
    try {
      pid = Number(fs.readFileSync(file, 'utf8').trim())
    } catch {
      return
    }
    this.removePidFile()
    if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return
    try {
      process.kill(pid, 0) // throws when the process is gone
    } catch {
      return
    }
    if (process.platform === 'linux') {
      try {
        const comm = fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim()
        if (comm !== 'aria2c') return // PID was reused by an unrelated process
      } catch {
        return
      }
    } else {
      return // cannot verify the identity of the process off Linux
    }
    try {
      process.kill(pid, 'SIGTERM')
      log('aria2', `terminated orphaned engine, pid ${pid}`)
    } catch {
      /* ignore */
    }
  }

  async start(): Promise<Aria2StartInfo> {
    if (this.starting) throw new Error('aria2 is already starting')
    this.starting = true
    try {
      return await this.doStart()
    } catch (e) {
      // Never leave a half-started engine running behind our back.
      this.ready = false
      this.closeWs()
      this.killProc()
      throw e
    } finally {
      this.starting = false
    }
  }

  private async doStart(): Promise<Aria2StartInfo> {
    const bin = this.findBinary()
    if (!bin) {
      throw new Error('aria2c binary not found. Place it at resources/aria2c or set ARIA2C_PATH.')
    }
    this.killOrphan()

    this.port = await this.pickPort()
    log('aria2', `starting engine on port ${this.port} (${bin})`)
    this.settings.set('rpcPort', this.port)

    try {
      const sf = this.sessionFile()
      fs.mkdirSync(path.dirname(sf), { recursive: true })
      if (!fs.existsSync(sf)) fs.writeFileSync(sf, '', { mode: 0o600 })
      const dir = this.settings.get('downloadDir')
      if (dir) fs.mkdirSync(dir, { recursive: true })
    } catch (e) {
      this.emit(
        'log',
        'cannot prepare session/download dir: ' + (e instanceof Error ? e.message : e)
      )
    }

    // aria2 refuses to start when --conf-path points at a missing file, so fall
    // back to passing the secret on the command line if it could not be written.
    let confFile: string | null
    try {
      const written = this.writeConfFile()
      confFile = fs.existsSync(written) ? written : null
    } catch (e) {
      log('aria2', 'could not write the config file: ' + (e instanceof Error ? e.message : e))
      confFile = null
    }
    if (!confFile) {
      this.lastError = 'engine secret could not be moved out of the command line'
    }
    const args = this.buildArgs(confFile)
    log('aria2', 'args: ' + redactArgs(args).join(' '))
    const binDir = path.dirname(bin)
    const env = {
      ...process.env,
      LD_LIBRARY_PATH: [binDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
    }
    // aria2 writes its console log to stdout (not stderr), so both are piped
    // into the diagnostic log.
    const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], env })
    this.proc = proc
    if (proc.pid) this.writePidFile(proc.pid)

    proc.on('error', (err) => {
      log('aria2', 'process error: ' + err.message)
      this.lastError = err.message
      this.emit('process-error', err)
    })
    proc.on('exit', (code, signal) => {
      log('aria2', `engine exited (code=${code} signal=${signal})`)
      this.ready = false
      this.closeWs()
      if (this.proc === proc) this.proc = null
      this.removePidFile()
      if (!this.stopping) this.emit('process-exit', { code, signal })
    })
    const capture = (chunk: Buffer): void => {
      for (const raw of chunk.toString().split('\n')) {
        const line = redactSecrets(raw.trim())
        if (!line) continue
        this.engineTail.push(line)
        if (this.engineTail.length > 60) this.engineTail.shift()
        log('aria2', line)
        if (/error|exception|aborted|fail/i.test(line)) this.lastError = line
      }
    }
    proc.stdout?.on('data', capture)
    proc.stderr?.on('data', capture)

    const deadline = Date.now() + START_DEADLINE
    for (;;) {
      if (await this.ping()) {
        this.ready = true
        this.openWs()
        return { port: this.port }
      }
      if (this.proc !== proc || Date.now() >= deadline) break
      await delay(250)
    }
    const detail = this.lastError || this.engineTail.slice(-3).join(' | ')
    log('aria2', 'engine did not become ready' + (detail ? ': ' + detail : ''))
    throw new Error('aria2c did not become ready' + (detail ? ` (${detail})` : ''))
  }

  private async ping(): Promise<boolean> {
    try {
      const v = (await this.request('aria2.getVersion', [], PING_TIMEOUT)) as { version?: string }
      return !!(v && v.version)
    } catch {
      return false
    }
  }

  /* ------------------------------------------------------------- rpc */

  /**
   * Send a JSON-RPC request over HTTP and resolve with `result`.
   * `params` excludes the secret token; it is prepended automatically.
   * Every call is bounded by `timeoutMs`.
   */
  request(method: string, params: unknown[] = [], timeoutMs = RPC_TIMEOUT): Promise<unknown> {
    const tokenParams = ['token:' + this.secret, ...params]
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 'req-' + ++this.id,
      method,
      params: tokenParams
    })
    return fetch(this.endpointHttp, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(timeoutMs)
    })
      .then((r) => r.json() as Promise<{ error?: { message?: string }; result?: unknown }>)
      .then((j) => {
        if (j.error) throw new Error(`${method}: ${j.error.message || JSON.stringify(j.error)}`)
        return j.result
      })
  }

  /* -------------------------------------------------------------- ws */

  private openWs(): void {
    if (this.ws || !this.ready || this.stopping) return
    let sock: WebSocket
    try {
      sock = new WebSocket(this.endpointWs, { handshakeTimeout: 5000 })
    } catch {
      return
    }
    this.ws = sock
    sock.on('open', () => this.emit('ws-open'))
    sock.on('message', (data) => this.onWsMessage(data))
    sock.on('close', () => {
      if (this.ws === sock) this.ws = null
      if (this.ready && !this.stopping && !this.wsReconnect) {
        this.wsReconnect = setTimeout(() => {
          this.wsReconnect = null
          if (this.ready && !this.stopping) this.openWs()
        }, 2000)
        this.wsReconnect.unref?.()
      }
    })
    sock.on('error', () => {
      /* the close handler drives reconnection */
    })
  }

  private closeWs(): void {
    if (this.wsReconnect) {
      clearTimeout(this.wsReconnect)
      this.wsReconnect = null
    }
    const sock = this.ws
    this.ws = null
    try {
      sock?.close()
    } catch {
      /* ignore */
    }
  }

  private onWsMessage(data: WebSocket.RawData): void {
    let msg: { method?: string; params?: unknown[] }
    try {
      msg = JSON.parse(data.toString())
    } catch {
      return
    }
    if (!msg.method) return
    this.emit('event', { method: msg.method, params: msg.params || [] })
    const cbs = this.wsListeners.get(msg.method)
    if (cbs) for (const cb of cbs) cb(msg.params || [])
  }

  /** Subscribe to an aria2 push event (e.g. aria2.onDownloadComplete). */
  onEvent(method: string, cb: (params: unknown[]) => void): () => void {
    const set = this.wsListeners.get(method) ?? new Set<(params: unknown[]) => void>()
    set.add(cb)
    this.wsListeners.set(method, set)
    return () => {
      set.delete(cb)
    }
  }

  /* --------------------------------------------------------- shutdown */

  /**
   * Graceful stop: save the session, ask the engine to quit, then escalate
   * SIGTERM -> SIGKILL. Bounded end to end so `will-quit` can never hang.
   */
  async shutdown(): Promise<void> {
    if (this.stopping) return
    this.stopping = true
    this.ready = false
    // Drop completed/failed results first: aria2 writes "error/unfinished"
    // downloads into the session, and a failure would then be retried on every
    // launch. Paused and waiting downloads are kept, so real resumes still work.
    try {
      await this.request('aria2.purgeDownloadResult', [], 1000)
    } catch {
      /* engine may already be gone */
    }
    try {
      await this.request('aria2.saveSession', [], 1000)
    } catch {
      /* engine may already be gone */
    }
    try {
      await this.request('aria2.shutdown', [], 1500)
    } catch {
      /* the engine exits before answering, which is expected */
    }
    this.closeWs()

    const p = this.proc
    this.proc = null
    if (p && !p.killed) {
      const exited = new Promise<boolean>((resolve) => p.once('exit', () => resolve(true)))
      try {
        p.kill('SIGTERM')
      } catch {
        /* ignore */
      }
      const ok = await Promise.race([exited, delay(5000).then(() => false)])
      if (!ok) {
        try {
          p.kill('SIGKILL')
        } catch {
          /* ignore */
        }
      }
    }
    this.removePidFile()
    this.stopping = false
  }
}
