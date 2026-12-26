/* global window, document */
// BrowserWindow end-to-end regression coverage for the issues fixed after the
// 1.0.2 QA review. These tests use the real Electron runtime and the bundled
// aria2 engine, not a mocked renderer.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import { _electron as electron } from 'playwright-core'
import electronPath from 'electron'

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const ROOT = process.cwd()
const ENGINE = join(ROOT, 'resources', 'aria2c')
const token = Math.random().toString(36).slice(2, 10)
const helloName = `hello-${token}.txt`
const switchName = `switch-${token}.txt`
const raceName = `race-${token}.txt`
const helloBody = Buffer.from(`hello ${token}\n`.repeat(128))
const switchBody = Buffer.from(`switched ${token}\n`.repeat(64))
const raceBody = Buffer.from('finished just after launch\n')
const torrentPayloadName = `torrent-${token}.bin`
const torrentDescriptorName = `torrent-${token}.torrent`
const torrentPayload = Buffer.from(`torrent payload ${token}\n`.repeat(2048))
const multiName = `multi-${token}`
const multiDescriptorName = `multi-${token}.torrent`
const multiFileNameA = `a-${token}.bin`
const multiFileNameB = `b-${token}.bin`
const multiFileA = Buffer.from(`multi file a ${token}\n`.repeat(1024))
const multiFileB = Buffer.from(`multi file b ${token}\n`.repeat(2048))
const watchName = `watch-${token}.bin`
const watchDescriptorFile = `watch-${token}.torrent`
const watchPayload = Buffer.from(`watch folder payload ${token}\n`.repeat(1024))
const agentName = `agent-${token}.txt`
const agentBody = Buffer.from(`agent ${token}\n`.repeat(20))
const proxiedName = `proxied-${token}.txt`
const proxiedBody = Buffer.from(`proxied ${token}\n`.repeat(32))
const agentUserAgents = []
let torrentFileBuffer = null
let multiTorrentFileBuffer = null
let watchTorrentFileBuffer = null
let watchDir = ''

let home
let env
let server
let port
let app
let page
let downloadDir
let originalClipboard = null
let switchFails = true

const SITE_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8'
}

function bencodeString(buffer) {
  return Buffer.concat([Buffer.from(`${buffer.length}:`), buffer])
}

function makeTorrent(announce, payload, name) {
  const pieceLength = 16384
  const pieces = []
  for (let offset = 0; offset < payload.length; offset += pieceLength) {
    pieces.push(
      createHash('sha1')
        .update(payload.subarray(offset, offset + pieceLength))
        .digest()
    )
  }
  const info = Buffer.concat([
    Buffer.from('d'),
    bencodeString(Buffer.from('length')),
    Buffer.from(`i${payload.length}e`),
    bencodeString(Buffer.from('name')),
    bencodeString(Buffer.from(name)),
    bencodeString(Buffer.from('piece length')),
    Buffer.from(`i${pieceLength}e`),
    bencodeString(Buffer.from('pieces')),
    bencodeString(Buffer.concat(pieces)),
    Buffer.from('e')
  ])
  return Buffer.concat([
    Buffer.from('d'),
    bencodeString(Buffer.from('announce')),
    bencodeString(Buffer.from(announce)),
    bencodeString(Buffer.from('info')),
    info,
    Buffer.from('e')
  ])
}

function makeMultiTorrent(announce, name, files) {
  const pieceLength = 16384
  const all = Buffer.concat(files.map((file) => file.data))
  const pieces = []
  for (let offset = 0; offset < all.length; offset += pieceLength) {
    pieces.push(
      createHash('sha1')
        .update(all.subarray(offset, offset + pieceLength))
        .digest()
    )
  }
  const entries = files.map((file) =>
    Buffer.concat([
      Buffer.from('d'),
      bencodeString(Buffer.from('length')),
      Buffer.from(`i${file.data.length}e`),
      bencodeString(Buffer.from('path')),
      Buffer.from('l'),
      bencodeString(Buffer.from(file.name)),
      Buffer.from('e'),
      Buffer.from('e')
    ])
  )
  const info = Buffer.concat([
    Buffer.from('d'),
    bencodeString(Buffer.from('files')),
    Buffer.from('l'),
    ...entries,
    Buffer.from('e'),
    bencodeString(Buffer.from('name')),
    bencodeString(Buffer.from(name)),
    bencodeString(Buffer.from('piece length')),
    Buffer.from(`i${pieceLength}e`),
    bencodeString(Buffer.from('pieces')),
    bencodeString(Buffer.concat(pieces)),
    Buffer.from('e')
  ])
  return Buffer.concat([
    Buffer.from('d'),
    bencodeString(Buffer.from('announce')),
    bencodeString(Buffer.from(announce)),
    bencodeString(Buffer.from('info')),
    info,
    Buffer.from('e')
  ])
}

function startServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((request, response) => {
      const pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname
      if (pathname.startsWith('/site/')) {
        serveSite(pathname, response)
        return
      }
      if (pathname === `/${torrentDescriptorName}`) {
        if (!torrentFileBuffer) {
          response.writeHead(503, { 'Content-Type': 'text/plain' })
          response.end('torrent not ready')
          return
        }
        response.writeHead(200, {
          'Content-Type': 'application/x-bittorrent',
          'Content-Length': torrentFileBuffer.length
        })
        response.end(torrentFileBuffer)
        return
      }
      if (pathname === `/${multiDescriptorName}`) {
        if (!multiTorrentFileBuffer) {
          response.writeHead(503, { 'Content-Type': 'text/plain' })
          response.end('torrent not ready')
          return
        }
        response.writeHead(200, {
          'Content-Type': 'application/x-bittorrent',
          'Content-Length': multiTorrentFileBuffer.length
        })
        response.end(multiTorrentFileBuffer)
        return
      }
      if (pathname === `/${agentName}`) {
        agentUserAgents.push(request.headers['user-agent'] || '')
        sendFile(request, response, agentBody)
        return
      }
      if (pathname === `/${proxiedName}`) {
        sendFile(request, response, proxiedBody)
        return
      }
      if (pathname === '/announce') {
        const body = Buffer.from('d8:intervali60e5:peers0:e')
        response.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': body.length })
        response.end(body)
        return
      }
      if (pathname === `/${raceName}`) {
        sendFile(request, response, raceBody)
        return
      }
      if (pathname === `/${switchName}`) {
        if (switchFails) {
          response.writeHead(404, { 'Content-Type': 'text/plain' })
          response.end('not found')
          return
        }
        sendFile(request, response, switchBody)
        return
      }
      if (pathname === `/${helloName}`) {
        sendFile(request, response, helloBody)
        return
      }
      response.writeHead(404, { 'Content-Type': 'text/plain' })
      response.end('not found')
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port
      resolve()
    })
  })
}

function serveSite(pathname, response) {
  const siteRoot = join(ROOT, 'site')
  let relative
  try {
    relative = decodeURIComponent(pathname.slice('/site/'.length))
  } catch {
    relative = ''
  }
  if (!relative) relative = 'index.html'
  const file = resolve(siteRoot, relative)
  if (file !== siteRoot && !file.startsWith(siteRoot + sep)) {
    response.writeHead(403)
    response.end('Forbidden')
    return
  }
  if (!existsSync(file)) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not found')
    return
  }
  const extension = file.slice(file.lastIndexOf('.'))
  response.writeHead(200, {
    'Content-Type': SITE_MIME[extension] || 'application/octet-stream'
  })
  response.end(readFileSync(file))
}

function sendFile(request, response, body) {
  const range = request.headers.range
  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range)
    if (match) {
      const start = Number(match[1])
      const end = match[2] ? Math.min(Number(match[2]), body.length - 1) : body.length - 1
      if (start >= body.length) {
        response.writeHead(416, { 'Content-Range': `bytes */${body.length}` })
        response.end()
        return
      }
      response.writeHead(206, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${body.length}`,
        'Accept-Ranges': 'bytes'
      })
      response.end(request.method === 'HEAD' ? undefined : body.subarray(start, end + 1))
      return
    }
  }
  response.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': body.length,
    'Accept-Ranges': 'bytes'
  })
  response.end(request.method === 'HEAD' ? undefined : body)
}

async function waitForEngine(targetPage) {
  await targetPage.waitForFunction(
    () => Boolean(document.querySelector('.engine-card.engine-online')),
    undefined,
    { timeout: 30_000 }
  )
}

async function setSiteMode(sitePage, lang, theme) {
  await sitePage.evaluate(
    ({ lang, theme }) => {
      localStorage.setItem('spate-site-lang', lang)
      localStorage.setItem('spate-site-theme', theme)
    },
    { lang, theme }
  )
  await sitePage.reload({ waitUntil: 'domcontentloaded' })
  await sitePage.waitForFunction(
    ({ lang, theme }) => {
      const root = document.documentElement
      const label = document.querySelector('#language-toggle [data-i18n="nav.language"]')
      return (
        root.lang === lang &&
        root.dataset.theme === theme &&
        root.classList.contains('dark') === (theme === 'dark') &&
        label?.textContent?.trim() === (lang === 'en' ? 'Arabic' : 'English')
      )
    },
    { lang, theme },
    { timeout: 15_000 }
  )
  await sitePage.waitForTimeout(300)
}

async function launchApp() {
  const electronApp = await electron.launch({
    executablePath: electronPath,
    args: ['.', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    cwd: ROOT,
    env,
    timeout: 60_000
  })
  const window = await electronApp.firstWindow({ timeout: 60_000 })
  await window.waitForLoadState('domcontentloaded')
  await waitForEngine(window)
  return { electronApp, window }
}

async function addDownload(url) {
  await page.getByRole('button', { name: 'New download' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Download links').fill(url)
  await dialog.getByRole('button', { name: 'Start download' }).click()
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 })
}

async function waitForRow(className, name) {
  await page.locator(`.download-row.${className}`, { hasText: name }).first().waitFor({
    state: 'visible',
    timeout: 30_000
  })
}

async function readDownloaded(name) {
  const file = join(downloadDir, name)
  assert.ok(existsSync(file), `expected ${file} to exist`)
  return readFileSync(file)
}

async function audit(targetPage, label) {
  const hasAxe = await targetPage.evaluate(() => Boolean(window.axe))
  if (!hasAxe) await targetPage.evaluate(axeSource)
  const results = await targetPage.evaluate(async () => {
    return await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] }
    })
  })
  const summary = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.map((node) => node.target.join(' ')).slice(0, 5)
  }))
  assert.equal(
    results.violations.length,
    0,
    `${label} has accessibility violations: ${JSON.stringify(summary, null, 2)}`
  )
}

async function setEffectiveTheme(wanted) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    if (dark === (wanted === 'dark')) return
    await page.locator('.theme-toggle').click()
    await page.waitForTimeout(150)
  }
  throw new Error(`could not switch to the ${wanted} theme`)
}

before(async () => {
  if (!existsSync(ENGINE)) {
    throw new Error('resources/aria2c is missing; run bash scripts/build_aria2.sh before test:e2e')
  }
  home = mkdtempSync(join(tmpdir(), 'spate-e2e-'))
  env = {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
  }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  await startServer()
  torrentFileBuffer = makeTorrent(
    `http://127.0.0.1:${port}/announce`,
    torrentPayload,
    torrentPayloadName
  )
  multiTorrentFileBuffer = makeMultiTorrent(`http://127.0.0.1:${port}/announce`, multiName, [
    { name: multiFileNameA, data: multiFileA },
    { name: multiFileNameB, data: multiFileB }
  ])
  watchTorrentFileBuffer = makeTorrent(`http://127.0.0.1:${port}/announce`, watchPayload, watchName)
  watchDir = join(home, 'watch')
  mkdirSync(watchDir, { recursive: true })

  const launched = await launchApp()
  app = launched.electronApp
  page = launched.window
  originalClipboard = await app.evaluate(async ({ clipboard }) => await clipboard.readText())
  downloadDir = await page.evaluate(async () => await window.api.settings.get('downloadDir'))
  assert.equal(typeof downloadDir, 'string')
  mkdirSync(downloadDir, { recursive: true })
})

after(async () => {
  if (app) {
    try {
      if (originalClipboard !== null) {
        await app.evaluate(async ({ clipboard }, text) => {
          await clipboard.writeText(text)
        }, originalClipboard)
      }
    } catch {
      /* keep the test teardown quiet */
    }
    await app.close().catch(() => {})
    app = null
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve))
  }
  if (home) rmSync(home, { recursive: true, force: true })
})

test('enforces a desktop-sized minimum window', async () => {
  const minimum = await app.evaluate(({ BrowserWindow }) => {
    const win =
      BrowserWindow.getAllWindows().find((candidate) => candidate.getTitle() === 'SPATE') ??
      BrowserWindow.getAllWindows()[0]
    return win ? win.getMinimumSize() : null
  })
  assert.deepEqual(minimum, [1120, 620])
})

test('opens the user guide from the empty downloads screen', async () => {
  await page.getByRole('button', { name: 'Open the guide' }).click()
  await page.getByRole('heading', { name: 'User guide', level: 1 }).waitFor()
  await page.getByRole('navigation', { name: 'On this page' }).waitFor()
  await page.getByRole('button', { name: 'Downloads', exact: true }).click()
  await page.getByRole('button', { name: 'Add your first download' }).waitFor()
})

test('downloads a file, retries a failed HTTP link, and saves both', async () => {
  const helloUrl = `http://127.0.0.1:${port}/${helloName}`
  await addDownload(helloUrl)
  await waitForRow('row-complete', helloName)
  assert.deepEqual(await readDownloaded(helloName), helloBody)

  const switchUrl = `http://127.0.0.1:${port}/${switchName}`
  await addDownload(switchUrl)
  await waitForRow('row-error', switchName)
  const failedRow = page.locator('.download-row.row-error', { hasText: switchName }).first()
  const failureText = await failedRow.innerText()
  assert.ok(
    !failureText.includes('No URI data is available'),
    'the failed row must not show aria2.getUris error text'
  )
  await audit(page, 'failed download row')

  switchFails = false
  await failedRow.getByRole('button', { name: 'Retry' }).click()
  await waitForRow('row-complete', switchName)
  assert.deepEqual(await readDownloaded(switchName), switchBody)

  await page.waitForFunction(
    ({ hello, switched }) => {
      const text = localStorage.getItem('spate.history.v1') || ''
      return text.includes(hello) && text.includes(switched)
    },
    { hello: helloName, switched: switchName },
    { timeout: 15_000 }
  )
})

test('never pre-fills the Add dialog implicitly, but the toast action does', async () => {
  const first = `https://example.com/clip-first-${token}.txt`
  await app.evaluate(async ({ clipboard }, text) => {
    await clipboard.writeText(text)
  }, first)
  await page
    .getByRole('status')
    .filter({ hasText: 'A link was found' })
    .waitFor({ timeout: 10_000 })
  await page.getByRole('button', { name: 'New download' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Download links').waitFor()
  assert.equal(await dialog.getByLabel('Download links').inputValue(), '')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await dialog.waitFor({ state: 'hidden' })
  // Let the first clipboard toast expire so the next click can only target a
  // freshly created toast for the second URL.
  await page
    .locator('.toast')
    .waitFor({ state: 'detached', timeout: 10_000 })
    .catch(() => {})

  const second = `https://example.com/clip-second-${token}.txt`
  await app.evaluate(async ({ clipboard }, text) => {
    await clipboard.writeText(text)
  }, second)
  await page.getByRole('button', { name: 'Add link' }).waitFor({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Add link' }).click()
  const prefilled = page.getByRole('dialog')
  await prefilled.getByLabel('Download links').waitFor()
  assert.equal(await prefilled.getByLabel('Download links').inputValue(), second)
  await prefilled.getByRole('button', { name: 'Close' }).click()
  await prefilled.waitFor({ state: 'hidden' })
})

test('keeps completed history after the app restarts', async () => {
  await app.evaluate(async ({ clipboard }, text) => {
    await clipboard.writeText(text)
  }, originalClipboard ?? '')
  await app.close()
  app = null

  const launched = await launchApp()
  app = launched.electronApp
  page = launched.window

  await page
    .locator('.download-row.row-complete', { hasText: helloName })
    .first()
    .waitFor({ state: 'visible', timeout: 20_000 })
  await page
    .locator('.download-row.row-complete', { hasText: switchName })
    .first()
    .waitFor({ state: 'visible', timeout: 20_000 })
})

test('has no automated accessibility violations in the main regression screens', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setEffectiveTheme('light')
  await audit(page, 'light downloads')

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Where downloads live' }).waitFor()
  const category = page.getByLabel('Video')
  const original = await category.inputValue()
  await category.fill(`${original}Edited`)
  await page.getByText('Unsaved changes').waitFor()
  await audit(page, 'light settings general with unsaved changes')
  await category.fill(original)
  await page.getByText('Unsaved changes').waitFor({ state: 'detached' })

  await page.getByRole('tab', { name: 'Speed' }).click()
  await audit(page, 'light settings speed')

  await page.getByRole('tab', { name: 'Network' }).click()
  await audit(page, 'light settings network')

  await page.getByRole('tab', { name: 'Schedule' }).click()
  await audit(page, 'light settings schedule')

  await setEffectiveTheme('dark')
  await page.getByRole('tab', { name: 'About' }).click()
  await page.getByRole('heading', { name: 'About SPATE' }).waitFor()
  await audit(page, 'dark settings about')

  await page.getByRole('button', { name: 'Open diagnostic log' }).last().click()
  const logDialog = page.getByRole('dialog')
  await logDialog.waitFor()
  await logDialog.locator('.log-view').waitFor({ timeout: 10_000 })
  // The footer actions start disabled until the log tail resolves. Wait for
  // the loaded state so axe checks contrast of the real controls, not the
  // transient loading placeholders.
  await page.waitForFunction(
    () => {
      const dialog = document.querySelector('[role="dialog"]')
      if (!dialog?.querySelector('.log-view')) return false
      const enabled = (label) => {
        const button = Array.from(dialog.querySelectorAll('button')).find((entry) =>
          (entry.textContent || '').includes(label)
        )
        return Boolean(button && !button.disabled)
      }
      return enabled('Show file') && enabled('Clear log') && enabled('Copy all')
    },
    undefined,
    { timeout: 10_000 }
  )
  await page.waitForTimeout(200)
  await audit(page, 'dark log dialog')
  await logDialog.getByRole('button', { name: 'Close' }).click()
  await logDialog.waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: 'Downloads', exact: true }).click()
  await page.getByRole('button', { name: 'New download' }).click()
  const addDialog = page.getByRole('dialog')
  await addDialog.waitFor()
  await addDialog.locator('summary').click()
  await audit(page, 'dark add dialog and advanced options')
  await addDialog.getByRole('button', { name: 'Close' }).click()
  await addDialog.waitFor({ state: 'hidden' })
})

test('offers a translated, accessible in-app guide with working navigation', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Downloads', exact: true }).click()
  await page.keyboard.press('F1')
  await page.getByRole('heading', { name: 'User guide', level: 1 }).waitFor()
  await page
    .getByRole('heading', { name: 'Your first download in three steps.', level: 2 })
    .waitFor()
  await page.getByRole('navigation', { name: 'On this page' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr')

  await setEffectiveTheme('light')
  await audit(page, 'light user guide')

  await page.getByRole('button', { name: 'Start a download' }).click()
  await page.getByRole('dialog').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: 'Fix problems' }).click()
  await page.waitForFunction(
    () => {
      const section = document.getElementById('guide-fix')
      const box = section?.getBoundingClientRect()
      return Boolean(box && box.top >= 0 && box.top < 500)
    },
    undefined,
    { timeout: 5000 }
  )

  await page.locator('.sidebar-preferences .segmented button').nth(1).click()
  await page
    .getByRole('heading', {
      name: '\u062f\u0644\u064a\u0644 \u0627\u0644\u0627\u0633\u062a\u062e\u062f\u0627\u0645',
      level: 1
    })
    .waitFor()
  await page
    .getByRole('heading', {
      name: '\u0623\u0648\u0644 \u062a\u0646\u0632\u064a\u0644 \u0644\u0643 \u0641\u064a \u062b\u0644\u0627\u062b \u062e\u0637\u0648\u0627\u062a.',
      level: 2
    })
    .waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl')
  await audit(page, 'light user guide in Arabic')

  await page.locator('.sidebar-preferences .segmented button').nth(0).click()
  await page.getByRole('heading', { name: 'User guide', level: 1 }).waitFor()
  await setEffectiveTheme('dark')
  await audit(page, 'dark user guide')
})

test('checks for a newer release and downloads it in-app with a verified checksum', async () => {
  const updateVersion = '99.0.0'
  const downloadsPath = await app.evaluate(({ app }) => app.getPath('downloads'))
  const updateDir = join(downloadsPath, 'SPATE Updates')
  const updateFile = join(updateDir, `spate-${updateVersion}.AppImage`)
  rmSync(updateDir, { recursive: true, force: true })

  const updateBody = Buffer.from(`update fixture ${token}\n`.repeat(512))
  const updateHash = createHash('sha256').update(updateBody).digest('hex')
  const assetUrl = `https://github.com/balnaimi/SPATE/releases/download/v${updateVersion}/spate-${updateVersion}.AppImage`
  const shaUrl = `${assetUrl}.sha256`
  const fixture = {
    version: updateVersion,
    apiUrl: 'https://api.github.com/repos/balnaimi/SPATE/releases?per_page=30',
    assetUrl,
    shaUrl,
    bodyBase64: updateBody.toString('base64'),
    shaText: `${updateHash}  spate-${updateVersion}.AppImage\n`
  }

  await app.evaluate(async (_electron, payload) => {
    const original = globalThis.fetch
    globalThis.__spateOriginalFetch = original
    const body = Buffer.from(payload.bodyBase64, 'base64')
    const release = [
      {
        tag_name: `v${payload.version}`,
        name: `SPATE ${payload.version}`,
        html_url: `https://github.com/balnaimi/SPATE/releases/tag/v${payload.version}`,
        draft: false,
        prerelease: false,
        assets: [
          {
            name: `spate-${payload.version}.AppImage`,
            browser_download_url: payload.assetUrl
          },
          {
            name: `spate-${payload.version}.AppImage.sha256`,
            browser_download_url: payload.shaUrl
          }
        ]
      }
    ]
    globalThis.fetch = async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === payload.apiUrl) {
        return new Response(JSON.stringify(release), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      }
      if (url === payload.shaUrl) {
        return new Response(payload.shaText, { status: 200 })
      }
      if (url === payload.assetUrl) {
        return new Response(body, {
          status: 200,
          headers: { 'content-length': String(body.length) }
        })
      }
      return original(input, init)
    }
  }, fixture)

  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('tab', { name: 'About' }).click()
    await page.getByRole('button', { name: 'Check for updates' }).click()

    const banner = page.locator('.banner-update')
    await banner.getByText('SPATE 99.0.0 is available', { exact: true }).waitFor()
    await audit(page, 'update available banner')

    await banner.getByRole('button', { name: 'Download' }).click()
    await banner.getByText('SPATE 99.0.0 is ready', { exact: true }).waitFor()
    await audit(page, 'update ready banner')

    assert.ok(existsSync(updateFile), `expected ${updateFile} to exist`)
    assert.deepEqual(readFileSync(updateFile), updateBody)
    assert.equal(createHash('sha256').update(readFileSync(updateFile)).digest('hex'), updateHash)
    assert.equal(await banner.getByRole('button', { name: 'Open folder' }).isVisible(), true)
  } finally {
    await app.evaluate(() => {
      if (globalThis.__spateOriginalFetch) {
        globalThis.fetch = globalThis.__spateOriginalFetch
        delete globalThis.__spateOriginalFetch
      }
    })
  }

  await page.locator('.banner-update').getByRole('button', { name: 'Later' }).click()
})

test('renders the website accessibly with a working mobile navigation menu', async () => {
  const siteUrl = `http://127.0.0.1:${port}/site/`
  const siteWindow = app.waitForEvent('window')
  await app.evaluate(async ({ BrowserWindow }, url) => {
    const site = new BrowserWindow({
      width: 1280,
      height: 900,
      show: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    await site.loadURL(url)
  }, siteUrl)
  const sitePage = await siteWindow
  await sitePage.waitForLoadState('domcontentloaded')
  await sitePage.emulateMedia({ reducedMotion: 'reduce' })

  await setSiteMode(sitePage, 'en', 'light')
  await audit(sitePage, 'website light English')
  await setSiteMode(sitePage, 'ar', 'light')
  await audit(sitePage, 'website light Arabic')
  await setSiteMode(sitePage, 'en', 'dark')
  await audit(sitePage, 'website dark English')
  await setSiteMode(sitePage, 'en', 'light')

  await app.evaluate(({ BrowserWindow }, url) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.webContents.getURL().startsWith(url)) window.setContentSize(390, 844)
    }
  }, siteUrl)
  await sitePage.waitForFunction(() => window.innerWidth <= 1020, undefined, { timeout: 10_000 })
  await sitePage.locator('#nav-toggle').waitFor({ state: 'visible' })
  assert.equal(await sitePage.locator('#site-nav').isVisible(), false)
  await audit(sitePage, 'website mobile light English')

  await sitePage.locator('#nav-toggle').click()
  await sitePage.waitForTimeout(300)
  assert.equal(await sitePage.locator('#nav-toggle').getAttribute('aria-expanded'), 'true')
  assert.equal(await sitePage.locator('#site-nav').isVisible(), true)
  await audit(sitePage, 'website mobile open navigation')

  await sitePage.locator('#site-nav a').first().click()
  await sitePage.waitForTimeout(200)
  assert.equal(await sitePage.locator('#nav-toggle').getAttribute('aria-expanded'), 'false')
  assert.equal(await sitePage.locator('#site-nav').isVisible(), false)
  await sitePage.close()
})

test('keeps a download that finishes in the startup cleanup window', async () => {
  const startedAt = Date.now()
  await app.close()
  app = null
  const launched = await launchApp()
  app = launched.electronApp
  page = launched.window

  const raceUrl = `http://127.0.0.1:${port}/${raceName}`
  const gid = await page.evaluate(
    async ({ url, dir }) => await window.api.rpc.call('aria2.addUri', [[url], { dir }]),
    { url: raceUrl, dir: downloadDir }
  )
  assert.equal(typeof gid, 'string')
  const file = join(downloadDir, raceName)
  const deadline = Date.now() + 3000
  while (!existsSync(file) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.ok(existsSync(file), 'the fast download should complete before the cleanup window ends')

  const remaining = Math.max(0, 2600 - (Date.now() - startedAt))
  if (remaining) await new Promise((resolve) => setTimeout(resolve, remaining))

  const stopped = await page.evaluate(async () => {
    return await window.api.rpc.call('aria2.tellStopped', [0, 100, ['gid', 'files', 'status']])
  })
  const kept =
    Array.isArray(stopped) &&
    stopped.some(
      (entry) =>
        Array.isArray(entry.files) &&
        entry.files.some((file) => typeof file.path === 'string' && file.path.endsWith(raceName))
    )
  assert.equal(kept, true, 'startup cleanup must not purge a download added after launch')
})

test('routes a download through the configured proxy', async () => {
  const seen = []
  const proxy = http.createServer((request, response) => {
    seen.push(request.url || '')
    let target
    try {
      target = new URL(request.url || '')
    } catch {
      response.writeHead(400)
      response.end('bad proxy request')
      return
    }
    const upstream = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: target.pathname + target.search,
        method: request.method,
        headers: request.headers
      },
      (upstreamResponse) => {
        response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers)
        upstreamResponse.pipe(response)
      }
    )
    upstream.on('error', () => {
      response.writeHead(502)
      response.end('upstream failed')
    })
    request.pipe(upstream)
  })
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  const proxyPort = proxy.address().port
  try {
    await page.evaluate(
      async (url) => await window.api.settings.set({ proxy: url }),
      `http://127.0.0.1:${proxyPort}`
    )
    await addDownload(`http://127.0.0.1:${port}/${proxiedName}`)
    await waitForRow('row-complete', proxiedName)
    assert.ok(
      seen.some((entry) => entry.endsWith(`/${proxiedName}`)),
      `expected the HTTP proxy to see ${proxiedName}, saw ${JSON.stringify(seen)}`
    )
  } finally {
    await page.evaluate(async () => await window.api.settings.set({ proxy: '' }))
    await new Promise((resolve) => proxy.close(resolve))
  }
})

test('applies a custom User-Agent to new downloads', async () => {
  const agent = `SPATE-E2E/${token}`
  await page.evaluate(async (value) => await window.api.settings.set({ userAgent: value }), agent)
  await addDownload(`http://127.0.0.1:${port}/${agentName}`)
  await waitForRow('row-complete', agentName)
  assert.ok(
    agentUserAgents.includes(agent),
    `expected the custom User-Agent, saw ${JSON.stringify(agentUserAgents)}`
  )
  await page.evaluate(async () => await window.api.settings.set({ userAgent: '' }))
})

test('starts a .torrent link as one download without saving the descriptor', async () => {
  const torrentUrl = `http://127.0.0.1:${port}/${torrentDescriptorName}`
  await addDownload(torrentUrl)
  await page
    .locator('.download-row', { hasText: torrentPayloadName })
    .first()
    .waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(2000)

  assert.equal(
    await page.locator('.download-row', { hasText: torrentDescriptorName }).count(),
    0,
    'the .torrent descriptor must not appear as a separate download row'
  )
  assert.ok(
    !readdirSync(downloadDir).includes(torrentDescriptorName),
    'the .torrent descriptor must not be written to the download folder'
  )
  assert.ok(
    readdirSync(downloadDir).every((name) => !name.endsWith('.torrent')),
    'no descriptor file should remain in the download folder'
  )
})

test('lets a torrent keep only the selected files', async () => {
  await addDownload(`http://127.0.0.1:${port}/${multiDescriptorName}`)
  const row = page.locator('.download-row', { hasText: multiName }).first()
  await row.waitFor({ state: 'visible', timeout: 30_000 })
  await page.waitForTimeout(800)

  await row.getByRole('button', { name: 'Select files' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await dialog.locator('.torrent-files-list').waitFor({ timeout: 15_000 })
  const second = dialog.getByRole('checkbox', { name: `${multiName}/${multiFileNameB}` })
  await second.waitFor()
  assert.equal(await second.isChecked(), true)
  await second.uncheck()
  await page.waitForTimeout(1500)
  assert.equal(
    await second.isChecked(),
    false,
    'polling must not reset a file selection while its dialog is open'
  )
  await audit(page, 'torrent files dialog')
  await dialog.getByRole('button', { name: 'Apply selection' }).click()
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 })

  let files = null
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    files = await page.evaluate(async (name) => {
      const keys = ['gid', 'bittorrent', 'files', 'status']
      const [active, waiting, stopped] = await Promise.all([
        window.api.rpc.call('aria2.tellActive', [keys]),
        window.api.rpc.call('aria2.tellWaiting', [0, 100, keys]),
        window.api.rpc.call('aria2.tellStopped', [0, 100, keys])
      ])
      const item = [...active, ...waiting, ...stopped].find(
        (entry) => entry.bittorrent?.info?.name === name
      )
      return item?.files?.map((file) => ({ path: file.path, selected: file.selected })) ?? null
    }, multiName)
    if (
      files?.some(
        (file) => file.path?.endsWith(`/${multiFileNameA}`) && file.selected === 'true'
      ) &&
      files?.some((file) => file.path?.endsWith(`/${multiFileNameB}`) && file.selected === 'false')
    ) {
      break
    }
    await page.waitForTimeout(250)
  }
  assert.ok(files, 'the multi-file torrent should still exist in aria2')
  assert.equal(files.find((file) => file.path?.endsWith(`/${multiFileNameB}`))?.selected, 'false')
  assert.equal(files.find((file) => file.path?.endsWith(`/${multiFileNameA}`))?.selected, 'true')

  await row.getByRole('button', { name: 'Select files' }).click()
  const again = page.getByRole('dialog')
  await again.waitFor()
  await again.locator('.torrent-files-list').waitFor({ timeout: 15_000 })
  assert.equal(
    await again.getByRole('checkbox', { name: `${multiName}/${multiFileNameB}` }).isChecked(),
    false,
    'the saved selection must be shown when the dialog opens again'
  )
  await again.getByRole('button', { name: 'Cancel' }).click()
  await again.waitFor({ state: 'hidden' })
})

test('adds torrents placed in the watch folder', async () => {
  await page.evaluate(
    async ({ folder }) => await window.api.settings.set({ watchFolder: folder }),
    { folder: watchDir }
  )
  const source = join(watchDir, watchDescriptorFile)
  writeFileSync(source, watchTorrentFileBuffer)
  await page
    .locator('.download-row', { hasText: watchName })
    .first()
    .waitFor({ state: 'visible', timeout: 30_000 })
  assert.ok(existsSync(source), 'the watch folder must not delete the source torrent')
  await page.evaluate(async () => await window.api.settings.set({ watchFolder: '' }))
})

test('asks before closing the window with unsaved Settings changes', async () => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Where downloads live' }).waitFor()
  await page.getByLabel('Video').fill('VideoUnsaved')
  await page.getByText('Unsaved changes').waitFor()
  await page.waitForTimeout(150)
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
  })
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].close()
  })
  await page.waitForTimeout(300)
  assert.ok(
    app.windows().some((window) => window.url().includes('/out/renderer/')),
    'a cancelled close must leave the window open'
  )

  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  })
  const closed = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].close()
  })
  await closed
  app = null
  page = null
})
