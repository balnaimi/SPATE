<div align="center">
  <img src="site/assets/logo.svg" width="84" height="84" alt="SPATE logo" />
  <h1>SPATE</h1>
  <p><strong>Stable Parallel Accelerated Transfer Engine</strong></p>
  <p>Every download, one calm flow.</p>
  <p>
    <a href="https://github.com/balnaimi/SPATE/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/balnaimi/SPATE?style=flat-square&color=0e7c7b" /></a>
    <a href="https://github.com/balnaimi/SPATE/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/balnaimi/SPATE/actions/workflows/ci.yml/badge.svg" /></a>
    <a href="LICENSE"><img alt="GPL-3.0-or-later license" src="https://img.shields.io/badge/license-GPLv3%2B-0e7c7b?style=flat-square" /></a>
    <a href="https://balnaimi.github.io/SPATE/"><img alt="Website" src="https://img.shields.io/badge/website-live-0e7c7b?style=flat-square" /></a>
  </p>
</div>

<p align="center">
  <img src="site/assets/shots/app-en-light.webp" alt="SPATE downloads window" width="900" />
</p>

SPATE is a desktop download manager for Linux that puts the full power of aria2 behind
a clear, bilingual interface. English is the default; Arabic is one switch away, with a
complete right-to-left layout. It is desktop-only: there is no Android, iOS, or
browser-hosted app build.

> **A personal project, shared to learn.** SPATE is something I built for my own use
> while learning to make software, and it follows my needs rather than a general
> audience. I share it in case it is useful or helps someone learn; it is not a
> commercial product, and it is not intended to cover everyone's workflow. The source
> is open under [GPL-3.0-or-later](LICENSE).

|               |                                                                     |
| ------------- | ------------------------------------------------------------------- |
| **Engine**    | Bundled aria2                                                       |
| **Protocols** | HTTP, HTTPS, FTP, SFTP, BitTorrent, Metalink                        |
| **Platform**  | Linux x86_64 desktop, AppImage                                      |
| **Interface** | English (default), Arabic (RTL)                                     |
| **License**   | GPL-3.0-or-later for SPATE; third-party notices in [NOTICE](NOTICE) |

## Download

Grab the latest AppImage from [GitHub Releases](https://github.com/balnaimi/SPATE/releases/latest).
Every release includes its changelog and a `.sha256` checksum.

```bash
chmod +x spate-*.AppImage
./spate-*.AppImage
sha256sum -c spate-*.AppImage.sha256
```

The checksum check needs the `.sha256` file from the same release in the same folder as
the AppImage.

## What it does

- **One queue, clear states.** Active, queued, completed, and failed downloads live in one
  list with search, pause, resume, retry, reorder, reveal, and clear actions. Completed and
  failed history survives restarts.
- **aria2, fully harnessed.** Segmented transfers, retries, timeouts, seeding status,
  torrent metadata, magnets, metalink files, and torrent links that start their contents
  directly without leaving a `.torrent` descriptor behind. Failed links retry from their
  stored source and options instead of asking aria2 for data it no longer has.
- **Smart pre-flight checks.** SPATE notices existing files, partial files, and the files
  inside a torrent before a download starts, and it reports when a resume is not possible.
- **Authentication when you need it.** Optional per-download HTTP/FTP/SFTP credentials and an
  SFTP private-key picker, with credentials redacted from the diagnostic log.
- **Torrent control.** Pick exactly which files a torrent downloads, add torrents
  automatically from a watch folder, and stop seeding at a time, a ratio, or both.
- **Network and per-download limits.** An HTTP(S) proxy with optional credentials
  and a bypass list, a custom User-Agent, and optional download/upload caps for
  each new transfer.
- **Speed with a schedule.** Download and upload limits plus time-of-day rules that switch
  bandwidth automatically.
- **A considerate desktop app.** Light, dark, and system themes; tray support (or an explicit
  fallback when the desktop has no tray); notifications; clipboard monitoring; keyboard
  shortcuts; and a diagnostic log for real support questions.
- **A guide inside the app.** Press F1 or open Guide from the sidebar for a bilingual
  walkthrough of adding links, choosing torrent files, shaping the queue, tuning speed and
  seeding, working with the network settings, and fixing stuck transfers.
- **Updates without a browser.** SPATE checks GitHub at startup and every six hours, and
  Settings → About can check now. When a release is available, it downloads the new AppImage
  inside the app with progress and cancellation, verifies its SHA-256 checksum, and saves it
  under Downloads for you to run.
- **A queue you can shape.** Editable category folders, queue reordering, and a clear
  confirmation before removing partial data. The app tells you what stays on disk and can
  delete the downloaded files too.
- **English by default, Arabic when you want it.** The interface and the website both ship
  with English and Arabic localization and right-to-left support.
- **Private by design.** No telemetry, no accounts, loopback-only aria2 RPC, a strict
  content security policy, and an allowlisted IPC bridge.

## Localization

The English interface is the base language and Arabic is optional. Interface text is not
hard-coded in components:

- Desktop app: [`src/locales/en.json`](src/locales/en.json) and
  [`src/locales/ar.json`](src/locales/ar.json)
- Website: [`site/i18n/en.json`](site/i18n/en.json) and
  [`site/i18n/ar.json`](site/i18n/ar.json)

The test suite enforces locale parity, checks that the English HTML matches the English
locale, and fails if Arabic text appears anywhere outside those translation files.

## Build from source

Requires Linux, Node.js 24.15 or newer, and npm. Electron 45 bundles Node.js 24.

```bash
git clone https://github.com/balnaimi/SPATE.git
cd SPATE
npm ci
sudo bash scripts/build_aria2.sh   # apt, dnf, pacman, or zypper; or set ARIA2C_PATH
npm run dev
```

Electron 45 downloads its runtime on first use instead of during `npm ci`. If
`npm run dev` or `npm run test:e2e` reports a missing Electron runtime, run
`node node_modules/electron/install.js` once.

The aria2 helper installs `aria2` with the distribution's package manager when it
is missing. Debian/Ubuntu wrappers use `libaria2.so.0`, which the script bundles
together with the other non-system shared libraries it needs. The release
workflow builds that bundle on Ubuntu.

Useful scripts:

```bash
npm test             # unit, component, and integration tests
npm run test:coverage # coverage report with configured floors
npm run test:e2e     # real BrowserWindow + aria2 end-to-end tests
npm run typecheck    # all TypeScript projects
npm run lint         # ESLint
npm run format:check # Prettier
npm run build        # production renderer, preload, and main bundles
npm run dist         # Linux AppImage (written to release/)
npm run site:serve   # preview the website at http://127.0.0.1:4173/
npm run gen:icon     # regenerate build/ icons from the SVG source
```

The full test suite runs aria2 integration tests when an engine is available and
skips those tests when it is not. Build the bundled engine or set `ARIA2C_PATH` to
run them. The end-to-end suite also needs the Electron runtime and, on a headless
machine, Xvfb (see [docs/TESTING.md](docs/TESTING.md)).

The release workflow builds the bundled aria2 engine, runs the browser tests and
end-to-end suite, checks the artifact, attaches the AppImage and its checksum, and
publishes the changelog entry as the release notes.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the process model and security
boundaries, [docs/TESTING.md](docs/TESTING.md) for the test layers, and
[docs/FEATURE-STUDY.md](docs/FEATURE-STUDY.md) for the comparison with Mister Download
Manager, Gopeed, and qBittorrent.

## Website

The landing page is at [balnaimi.github.io/SPATE](https://balnaimi.github.io/SPATE/).
Its static source lives in [`site/`](site) and is deployed with GitHub Pages. The home page
is English by default and has a language button that switches the entire page to Arabic,
including direction and locale-aware text.

## Versioning

SPATE follows [Semantic Versioning](https://semver.org/) and keeps a
[changelog](CHANGELOG.md). Major bumps cover breaking changes, minor bumps add features,
and patch bumps cover fixes and small improvements. Each release updates the changelog and
the version before a matching `vX.Y.Z` tag is pushed; the tag builds the release. The
`release:patch`, `release:minor`, and `release:major` scripts automate the version bump,
changelog, commit, and tag.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow and release policy.
The process, security boundaries, and test strategy are documented in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/TESTING.md](docs/TESTING.md).

## Security and support

- Report security problems privately to **bghub@balnaimi.com**. See [SECURITY.md](SECURITY.md).
- For questions and bugs, see [SUPPORT.md](SUPPORT.md).
- Contributions follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

SPATE is free software: you can redistribute it and/or modify it under the terms
of the GNU General Public License as published by the Free Software Foundation,
either version 3 of the License, or (at your option) any later version. See
[LICENSE](LICENSE) for the full text. The complete corresponding source for a
release is the matching tag in [this repository](https://github.com/balnaimi/SPATE);
GitHub also publishes source archives for every tag.

Releases up to v1.2.0 were published under the MIT License; those releases remain
available under MIT. The AppImage bundles the aria2 engine and other third-party
components under their own licenses; see [NOTICE](NOTICE) for the attribution and
source offer.
