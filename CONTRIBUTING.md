# Contributing to SPATE

Thanks for taking the time to help. SPATE is a small, careful desktop app, and
contributions should keep it that way.

## Ground rules

- Be kind and follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Never post secrets, tokens, private download URLs, or personal paths in an
  issue, pull request, commit, or screenshot.
- Report security problems privately as described in [SECURITY.md](SECURITY.md).

## Development setup

SPATE targets Linux and Node.js 24.15 or newer (matching the Node.js 24 runtime bundled with Electron 45).

```bash
git clone https://github.com/balnaimi/SPATE.git
cd SPATE
npm ci
# Build the bundled engine once for tests and packaging (Debian/Ubuntu):
sudo bash scripts/build_aria2.sh
npm run dev
```

A system `aria2c` can be used during development with `ARIA2C_PATH=/path/to/aria2c`.
The release build always uses the bundled engine.

The project keeps `typescript` on the newest release supported by the current
`typescript-eslint`, and `@types/node` on the Node.js major that Electron ships.
Update those two together with Electron and lint upgrades.

Useful commands:

```bash
npm test             # unit and integration tests
npm run typecheck    # all TypeScript projects
npm run lint         # ESLint
npm run format:check # Prettier
npm run build        # electron-vite production build
npm run dist         # build the Linux AppImage
npm run gen:icon     # regenerate build/icons from the SVG source
```

## Code and language rules

- All source, comments, commit messages, documentation, and website copy are
  written in English.
- Arabic belongs in the localization files only. The canonical app strings are
  `src/locales/en.json` and `src/locales/ar.json`; the website strings are
  `site/i18n/en.json` and `site/i18n/ar.json`.
- Do not hard-code interface text in components or the main process. Add a key to
  both locales, then use it.
- Keep both locale files at the same key set and without empty strings. The test
  suite checks parity and checks that the English HTML matches the English site
  locale.

## Semantics of a change

Choose the next version from the size of the change:

| Change                                                        | Bump  |
| ------------------------------------------------------------- | ----- |
| Breaking storage, IPC, or user-visible behavior               | major |
| New feature or notable improvement                            | minor |
| Bug fix, small UI tweak, documentation, CI or dependency work | patch |

Every release must:

1. Put its notes under `## [Unreleased]` in `CHANGELOG.md`.
2. Bump the version with `npm run release:patch`, `npm run release:minor`, or
   `npm run release:major`.
3. Push the resulting commit and tag.

The release script updates `package.json`, `package-lock.json`, and
`CHANGELOG.md`, then creates a `vX.Y.Z` tag. Pushing that tag runs the release
workflow, which checks the build, attaches the AppImage and its checksum, and
publishes the changelog section as the release notes.

## Pull requests

- Keep the change focused and describe the user-visible effect.
- Add or update tests when the change affects behavior.
- Run `npm test`, `npm run typecheck`, `npm run lint`, and
  `npm run format:check` before opening the pull request.
- Update both locales when adding interface text.
- Never bump the version by hand for a change; leave it to the release step.

By contributing, you agree that your contribution is licensed under the MIT
License used by this project.
