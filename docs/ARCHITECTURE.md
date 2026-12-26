# SPATE architecture

SPATE is a small Electron application around a long-running aria2 engine. The
code is deliberately split between a trusted main process, a sandboxed renderer,
and a narrow preload bridge.

## Process model

```text
Renderer (React, sandboxed, contextIsolation)
        │  window.api (allowlisted IPC)
        ▼
Preload bridge
        │  ipcRenderer.invoke / main → renderer events
        ▼
Main process (trusted)
  ├─ SettingsStore         user settings and validation
  ├─ Aria2Manager          spawns aria2c, loopback RPC, WebSocket notifications
  ├─ ClipboardMonitor      debounced clipboard polling
  ├─ SpeedScheduler        timed limits and global option changes
  ├─ WatchFolder           polls a folder for new torrent/metalink files
  ├─ TrayController        tray icon and notifications
  └─ IPC handlers          validation, file/folder allowlists, dialogs
        │  loopback JSON-RPC + WebSocket
        ▼
aria2c (bundled in packaged builds)
```

The renderer never receives Node or Electron APIs. The preload script exposes a
small typed `window.api`; the main process validates every IPC call before it
reaches aria2 or the file system.

## Main-process responsibilities

- **Settings** (`store.ts`, `validate.ts`): coerced, clamped settings with
  explicit writable keys. Category folders are now editable one-segment names
  and are rejected if they contain path separators or traversal.
- **Engine** (`aria2.ts`): picks a free loopback port, starts aria2c with a
  generated secret (or a restricted config file), exposes RPC with timeouts,
  and consumes WebSocket notifications. The session file is saved regularly so
  active transfers can resume after a clean restart.
- **Startup cleanup** (`index.ts`): aria2 restores error results from its
  session. The app snapshots stopped results before the window can add work and
  later removes only that snapshot, so a download completed shortly after launch
  is not mistaken for a restored failure.
- **Clipboard** (`clipboard.ts`): starts from the current clipboard value, so
  old clipboard content is not offered as a new download. It only emits URLs
  copied while SPATE is running.
- **Tray and window lifecycle**: tray availability is detected before the first
  window is created. If no tray host exists, start-minimized and minimize-to-tray
  are ignored and their controls are disabled rather than silently doing
  nothing.
- **Diagnostics** (`logger.ts`): append-only log with rotation and URL/password
  redaction. Credentials supplied per download are also redacted from aria2's
  captured console output, and proxy usernames/passwords are redacted too.
- **Network** (`network.ts`): proxy and User-Agent values become engine startup
  arguments and live `aria2.changeGlobalOption` updates. Proxy credentials stay
  in separate settings fields and never appear inside the proxy URL.
- **Watch folder** (`watchFolder.ts`): a five-second scan adds
  `.torrent`/`.metalink`/`.meta4` files only after their size and modification
  time are unchanged on two scans. A small state file remembers handled files;
  sources are never moved or deleted.
- **Torrent files** (`TorrentFilesDialog.tsx`): reads the live file list with
  `aria2.getFiles` and changes the selection with the narrowly allowlisted
  `aria2.changeOption` (`select-file` only).
- **Updates** (`updates.ts`, `updateDownload.ts`): network failures propagate to the
  renderer. A failed check is shown as a failure instead of "you are up to date".
  The downloader accepts only the exact AppImage and checksum paths for the
  advertised version in this repository, follows redirects only to GitHub release
  hosts, streams progress, supports cancellation, and verifies SHA-256 before
  saving an executable copy under `Downloads/SPATE Updates`. Nothing is installed
  or launched automatically.

## Download flow

1. `AddDownloadDialog` extracts URLs anywhere in a line, collects selected
   files, optional category, destination, connection overrides, and optional
   HTTP/FTP/SFTP credentials.
2. It preflights expected files, then calls the preload API.
3. The main process filters download options against `ALLOWED_DOWNLOAD_OPTIONS`
   and calls aria2.
4. `useDownloads` polls active, waiting, and stopped lists. Active downloads
   stay live; completed and failed downloads are merged into a capped local
   history in `localStorage`.
5. The source URLs and options of current-session downloads are kept in memory so
   **Retry** can re-add an item without `aria2.getUris` (which is unavailable for
   stopped results). History-only retries use the URIs stored with the record.
6. aria2's internal `[METADATA]` transfer that precedes a magnet is hidden once
   the real torrent exists. Torrent and metalink links are followed in memory
   (`--follow-torrent=mem`, `--follow-metalink=mem`); their descriptor download
   is suppressed from the UI and local history, and its completion notification
   is skipped.
7. Human-readable names come from the torrent metadata, the resolved path, or
   the source URL, never from a raw GID when a name is available. Completion and
   error notifications use the same naming helper. Metadata and descriptor
   completion no longer raise a separate desktop notification.

## Removing and retrying

- Removing an active, paused, or waiting download with partial data asks first.
  The user can keep the partial file, delete the file(s) as well, or cancel.
- Error 13 (existing file without an aria2 control file) offers a delete-and-retry
  action. Torrent retries without a stored source still ask the user to add the
  link again.
- The queue view can reorder waiting/paused items through
  `aria2.changePosition`.

## History and seeding

- Completed/failed records are persisted per profile, capped, and deduplicated by
  GID. Clearing finished records clears both aria2 results and local history.
- A torrent that has reached 100% while still active is labelled **Seeding** and
  its telemetry switches to upload speed.

## Security boundaries

- `contextIsolation`, renderer sandbox, no `nodeIntegration`, a restrictive CSP,
  and a validated preload surface.
- IPC method allowlists; aria2 RPC allowlists; option allowlists; parameter
  sanitization; loopback-only RPC with a per-run secret.
- The connection probe and metadata fetching reject private/blocked hosts to
  avoid SSRF.
- File operations are limited to directories the user chose or configured.
- Update links are trusted only when they point at this repository's release
  assets.
- Credential options (`http-user`, `http-passwd`, `ftp-user`, `ftp-passwd`,
  `private-key`) are allowed per download but are not written to SPATE's history
  or the diagnostic log. URL userinfo is redacted from logs as well. A URL with
  embedded credentials is still part of the source URL and should be treated as
  sensitive local history data.

## Desktop-only shell

SPATE is an Electron desktop application. The renderer uses a fixed desktop
layout: it has no narrow-window or touch breakpoints and no mobile viewport
metadata, and the main window enforces a 1120×620 minimum size. There are no
Android, iOS, or web-app build targets. The public website is a separate,
responsive promotional surface and is not part of the Electron application.

## Localizable UI

All interface text lives in `src/locales/en.json` and `src/locales/ar.json`; the
website uses `site/i18n/en.json` and `site/i18n/ar.json`. The test suite enforces
locale parity, source rules, and keyboard/accessibility behavior.

The in-app guide is a renderer page (`GuidePage.tsx`, with section metadata in
`guide.ts`). All prose lives in the two locale files, so the Arabic guide uses
the same mirrored layout as the rest of the app. The sidebar, the empty
downloads state, Settings → About, and F1 all open it.

## Related documents

- [Testing](TESTING.md)
- [Contributing](../CONTRIBUTING.md)
- [Security policy](../SECURITY.md)
