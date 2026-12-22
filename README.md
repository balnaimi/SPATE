<div align="center">
  <img src="site/assets/logo.svg" width="84" height="84" alt="SPATE logo" />
  <h1>SPATE</h1>
  <p><strong>Stable Parallel Accelerated Transfer Engine</strong></p>
  <p>Every download, one calm flow.</p>
  <p>
    <a href="https://github.com/balnaimi/SPATE/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/balnaimi/SPATE?style=flat-square&color=0e7c7b" /></a>
    <a href="https://github.com/balnaimi/SPATE/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/balnaimi/SPATE/actions/workflows/ci.yml/badge.svg" /></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-0e7c7b?style=flat-square" /></a>
    <a href="https://balnaimi.github.io/SPATE/"><img alt="Website" src="https://img.shields.io/badge/website-live-0e7c7b?style=flat-square" /></a>
  </p>
</div>

<p align="center">
  <img src="site/assets/shots/app-en-light.webp" alt="SPATE downloads window" width="900" />
</p>

SPATE is a desktop download manager for Linux that puts the full power of aria2 behind
a clear, bilingual interface. English is the default; Arabic is one switch away, with a
complete right-to-left layout.

|               |                                                        |
| ------------- | ------------------------------------------------------ |
| **Engine**    | Bundled aria2                                          |
| **Protocols** | HTTP, HTTPS, FTP, SFTP, BitTorrent, Metalink           |
| **Platform**  | Linux x86_64, AppImage                                 |
| **Interface** | English (default), Arabic (RTL)                        |
| **License**   | MIT for SPATE; third-party notices in [NOTICE](NOTICE) |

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
  list with search, pause, resume, retry, reveal, and clear actions.
- **aria2, fully harnessed.** Segmented transfers, retries, timeouts, seeding controls,
  torrent metadata, magnets, and metalink files.
- **Smart pre-flight checks.** SPATE notices existing files, partial files, and the files
  inside a torrent before a download starts, and it reports when a resume is not possible.
- **Speed with a schedule.** Download and upload limits plus time-of-day rules that switch
  bandwidth automatically.
- **A considerate desktop app.** Light, dark, and system themes; tray support; notifications;
  clipboard monitoring; and a diagnostic log for real support questions.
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
sudo bash scripts/build_aria2.sh   # Debian/Ubuntu; or set ARIA2C_PATH to a system aria2c
npm run dev
```

Useful scripts:

```bash
npm test             # unit and integration tests
npm run typecheck    # all TypeScript projects
npm run lint         # ESLint
npm run format:check # Prettier
npm run build        # production renderer, preload, and main bundles
npm run dist         # Linux AppImage (written to release/)
npm run gen:icon     # regenerate build/ icons from the SVG source
```

The release workflow builds the bundled aria2 engine, checks the artifact, attaches the
AppImage and its checksum, and publishes the changelog entry as the release notes.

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

## Security and support

- Report security problems privately to **bghub@balnaimi.com**. See [SECURITY.md](SECURITY.md).
- For questions and bugs, see [SUPPORT.md](SUPPORT.md).
- Contributions follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

SPATE is licensed under the [MIT License](LICENSE). The AppImage bundles the aria2 engine
and other third-party components under their own licenses; see [NOTICE](NOTICE) for the
attribution and source offer.
