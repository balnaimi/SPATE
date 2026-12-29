# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## Versioning policy

- **Major** (`X.0.0`) — breaking changes: storage format, IPC API, or behavior that requires user action.
- **Minor** (`0.X.0`) — new features and notable improvements.
- **Patch** (`0.0.X`) — bug fixes, small interface tweaks, documentation, and build changes.

Every release that ships replaces its notes under `[Unreleased]` with a dated section,
bumps the version in `package.json`, and is published from a matching `vX.Y.Z` tag.

## [Unreleased]

### Changed

- Clarify on the website and in the README that SPATE is a personal learning
  project built around the author's own needs, shared in case it helps someone
  else, and not a general-purpose or commercial product. It remains open source
  under GPL-3.0-or-later.

## [2.3.0] - 2026-12-26

### Changed

- Keep the Electron app explicitly desktop-only: remove narrow-window/mobile
  layout breakpoints and the renderer viewport metadata, and enforce a 1120×620
  minimum window. The separate promotional website remains responsive.

## [2.2.0] - 2026-12-25

### Added

- Add an in-app update downloader. Clicking Download now fetches the newer
  AppImage inside SPATE with progress and cancellation, verifies its SHA-256
  checksum, and saves it under `Downloads/SPATE Updates`. Manual update checks
  also offer a Download action, and untrusted release URLs are rejected.

## [2.1.0] - 2026-12-25

### Added

- Add an in-app user guide, reachable from the sidebar, the empty downloads
  screen, Settings → About, and F1. It includes a quick-start, contents
  navigation, and coverage of adding downloads, torrents, managing the queue,
  performance, speed and seeding, folders, network, troubleshooting, and
  keyboard shortcuts. The guide is available in English and Arabic.

### Changed

- Settings → About, the empty downloads state, and the keyboard shortcut list
  now link to the guide.

## [2.0.0] - 2026-12-23

### Changed

- Relicensed SPATE under the GNU General Public License, version 3 or later
  (GPL-3.0-or-later), replacing MIT. Releases up to v1.2.0 remain available under
  MIT. The license text and updated notices ship inside the AppImage, and the
  complete corresponding source is available at the matching repository tag.

## [1.2.0] - 2026-12-23

### Added

- Torrent files dialog: inspect and select which files a torrent downloads,
  including live changes on a running torrent, with search and select-all/none.
- Torrent watch folder: automatically add `.torrent`, `.metalink`, and `.meta4`
  files from a chosen folder, optionally saving them under a category. Source
  files are never moved or deleted.
- Network settings: HTTP(S) proxy with optional username/password, a no-proxy
  list, and a custom User-Agent. Changes apply live to new connections, and
  proxy credentials are redacted from diagnostic logs.
- Optional per-download download and upload speed limits in the Add dialog.
- Seed ratio limit beside the existing seed-time control.
- Feature study comparing SPATE with Mister Download Manager, Gopeed, and
  qBittorrent in `docs/FEATURE-STUDY.md`.
- End-to-end coverage for selective torrent files, watch-folder adding, a real
  HTTP proxy, a custom User-Agent, and the new accessibility screens.

### Changed

- The Add dialog's advanced section now includes per-download speed limits.
- Settings gains a Network tab, and the General tab gains a Torrent watch folder
  with an optional category destination.
- Engine startup and live updates now share the same proxy and User-Agent
  logic; the aria2 option value for `select-file` is narrowly allowlisted for
  existing downloads.

## [1.1.1] - 2026-12-23

### Fixed

- Torrent and metalink links now start their contents in one step. aria2 follows
  the descriptor in memory, so the `.torrent`/`.metalink` file is no longer
  saved or listed as a separate completed download, and the duplicate
  completion notification is suppressed.

## [1.1.0] - 2026-12-23

### Added

- Persist completed and failed download history across restarts, capped and
  deduplicated locally, with clear-finished and per-item removal.
- Add optional per-download HTTP/FTP/SFTP credentials and an SFTP private-key
  picker in the Add dialog.
- Add queue reordering for waiting and paused downloads.
- Add keyboard shortcuts for new download, search, and settings.
- Make category folders editable from Settings, with validation against
  path-traversal and separator characters.
- Show a Seeding status for completed torrents that are still uploading.
- Ask before removing an active or paused download with partial data, with an
  option to delete the downloaded files too.
- Disable tray-only settings when the desktop has no tray, and warn before
  closing or quitting with unsaved Settings changes.
- Add a Playwright Electron end-to-end suite covering real aria2 downloads,
  retry, clipboard behavior, history persistence, accessibility with axe-core,
  and the website in light/dark, English/Arabic, desktop/mobile modes.
- Add architecture and testing documentation.

### Changed

- Retry now reuses the source URIs and download options saved when the transfer
  was added instead of calling `aria2.getUris` on stopped results.
- Queued and failed downloads show a name derived from the source URI; torrent
  metadata pseudo-downloads are hidden once the real torrent exists.
- The Add dialog finds URLs inside surrounding text, reports ignored lines, and
  makes both input modes visible when both contain data.
- The clipboard monitor ignores whatever was already on the clipboard at
  startup; the Add dialog no longer pulls a clipboard URL in unless the toast
  action is used.
- Update checks propagate failures to the UI instead of falsely reporting that
  the app is up to date.
- Startup cleanup removes only stopped results captured from the previous
  session, so a download that finishes just after launch is not purged.
- Local/LAN probe failures keep the configured connection defaults instead of
  forcing a single connection.
- The bundled engine build script supports apt, dnf, pacman, and zypper.
- Accessibility contrast tokens were raised for both the app and website; the
  website gained a mobile navigation menu, a correctly named language switch,
  and keyboard-focusable scrollable command blocks.
- The release workflow now runs the end-to-end suite as a release gate.

### Fixed

- Retry of a failed HTTP download no longer surfaces aria2's
  `No URI data is available for GID` error or leaves the row failed.
- Clipboard URLs are no longer added alongside a torrent/metalink selected in
  the Add dialog.
- Failed rows use readable names and no longer duplicate identical raw error
  messages.
- The Add dialog no longer loses URLs embedded in prose.
- The light and dark themes, status pills, and progress bars meet the tested
  contrast and ARIA requirements.

### Security

- URL userinfo, credential options, and private-key paths are redacted from the
  diagnostic log. Credentials entered in the Add dialog's authentication fields
  are not stored in SPATE history; a credential-bearing source URL remains
  sensitive local history data.

## [1.0.2] - 2026-12-22

### Changed

- Refreshed all direct dependencies to their newest stable compatible releases,
  including Electron 45.8.2 (Chromium 156, Node.js 24.24), Vite 8.4.5,
  electron-vite 6.0.0, Vitest 5.1.2, jsdom 31.3.0, i18next 27.2.16,
  react-i18next 18.0.4, electron-builder 26.18.1, and TypeScript 6.0.3.
  TypeScript 7.1.2 is not yet supported by the current typescript-eslint.
- Raised the development and CI baseline to Node.js 24.15, with Node.js 24 type
  definitions matching the runtime bundled with Electron 45.

### Fixed

- The packaged GUI smoke test now isolates its XDG config directory and looks for
  settings in that same path, so a real startup is verified reliably.

## [1.0.1] - 2026-12-22

### Changed

- Expanded the SPATE name throughout the app, website, package metadata, and
  documentation: **S**table **P**arallel **A**ccelerated **T**ransfer **E**ngine.

## [1.0.0] - 2026-12-22

### Added

- SPATE, a bilingual Linux desktop download manager built on aria2.
- A new application window with a live flow summary, queue tabs, search, download
  controls, per-download error details, and a diagnostic log.
- English as the default interface language, with a complete right-to-left Arabic
  interface loaded from locale files.
- Support for HTTP, HTTPS, FTP, SFTP, BitTorrent, and Metalink downloads, including
  segmented transfers, retries, torrent metadata, and seeding controls.
- Smart pre-flight checks for existing files, partial files, and torrent contents.
- Download and upload speed limits with time-of-day scheduling.
- Settings for concurrency, connections, retries, timeouts, tray behavior,
  notifications, and clipboard monitoring.
- A GitHub Pages website with an English home page and an in-place Arabic switch.
- Semantic versioning, a changelog-backed release workflow, and automated AppImage
  builds with SHA-256 checksums.
- A diagnostic log, engine version reporting, and an update checker that only
  follows trusted release assets.
- Automated checks for tests, type safety, linting, formatting, and localization
  parity.

### Security

- Strict content security policy for the packaged renderer.
- Context isolation and a sandboxed renderer with a validated preload bridge.
- Allowlisted IPC and aria2 options, path validation, and loopback-only RPC.
- Release URLs are validated before the app or the website links to them.

### Fixed

- Not applicable for the first public release.
