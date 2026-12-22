import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

/**
 * Strict Content-Security-Policy for packaged builds only. The dev server needs
 * inline scripts and a websocket for HMR, so this is injected at build time.
 *
 * `file:` is listed alongside 'self' because the packaged renderer is loaded
 * from a file:// URL; without it the bundle itself would be blocked. No remote
 * origin is ever allowed and `connect-src 'none'` blocks all network access
 * from the renderer (it talks to the main process over IPC only).
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self' file:",
  "style-src 'self' 'unsafe-inline' file:",
  "img-src 'self' data: file:",
  "font-src 'self' file:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ')

function cspPlugin(): Plugin {
  return {
    name: 'spate-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        `    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n  </head>`
      )
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), cspPlugin()]
  }
})
