# Testing SPATE

## Unit and integration tests

```bash
npm test
npm run test:coverage
```

`npm test` runs the Vitest suite: logic helpers, the settings store, IPC and
engine RPC integration, React hook tests in jsdom, the updater's trust,
redirect, checksum, cancellation, and progress tests, desktop-shell rules
(no narrow-window breakpoints, mobile viewport, or mobile build targets),
locale/source rules, and the website's static tests. `npm run test:coverage`
uses the configured coverage floors.

The aria2 integration tests need a real engine. If `resources/aria2c` exists, or
`ARIA2C_PATH` points at a usable binary, they run. Otherwise the eight engine
tests are skipped rather than failed:

```bash
bash scripts/build_aria2.sh
npm test

# Or use the engine already installed on the system:
ARIA2C_PATH="$(command -v aria2c)" npm test
```

## End-to-end tests

```bash
node node_modules/electron/install.js  # Electron 45 downloads its runtime on first use
npm run test:e2e
```

On a headless Linux machine, wrap the command in Xvfb:

```bash
xvfb-run -a npm run test:e2e
```

The end-to-end suite launches the built application with the real Electron
runtime and the real aria2 engine. It covers:

- an HTTP download completing, a failed link retrying, and the file contents;
- a `.torrent` link starting its contents without saving or listing the descriptor;
- selecting files inside a real torrent and seeing aria2 apply the selection;
- a torrent placed in the watch folder being added automatically;
- an HTTP download through a real local proxy and a custom User-Agent observed
  by the test server;
- the clipboard toast action and the absence of implicit clipboard prefill;
- completed/failed history surviving an application restart;
- the in-app guide opening from the empty state, its contents navigation, its
  quick actions, and English/Arabic RTL switching via F1;
- checking for an update with a mocked release, downloading the AppImage inside the
  app, verifying its checksum, and finding it in `Downloads/SPATE Updates`;
- the main window enforcing its desktop 1120×620 minimum size;
- axe accessibility checks on the downloads list, the user guide in both
  languages and themes, settings (including the unsaved indicator, Speed,
  Network, and Schedule), the torrent-files dialog, log dialog, Add dialog, and
  the website in light/dark and English/Arabic modes, including the mobile
  navigation menu.

The suite stores its state in a temporary HOME/XDG profile, runs its own local
HTTP server, and restores the system clipboard when it finishes. It builds the
renderer itself, so the only prerequisites are the aria2 engine and the Electron
runtime.

## Website preview

```bash
npm run site:serve
```

This serves `site/` on `http://127.0.0.1:4173/` for local checks.

## CI and releases

The CI workflow runs typechecking, linting, formatting, unit/integration tests,
the production build, and the end-to-end suite under Xvfb. The release workflow
runs the same checks before building the AppImage, then verifies and smoke-tests
the packaged artifact.
