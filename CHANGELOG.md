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
