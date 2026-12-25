# Security Policy

SPATE is a desktop application that runs a local aria2 engine and handles downloads,
file paths, and release metadata. Security reports are welcome.

## Supported versions

Only the latest release receives security fixes. Please test against the most recent
release before reporting a problem.

## Reporting a vulnerability

Send a private report to **bghub@balnaimi.com**. Do not open a public issue for a
security problem.

Please include:

- the SPATE version and your Linux distribution;
- a clear description of the problem and its impact;
- steps to reproduce it, if possible;
- any relevant log excerpt with private URLs, paths, and tokens removed.

You can expect an acknowledgement within three business days, best effort. If a
fix is needed, it will ship in a patch release and the advisory will be published
once a corrected build is available.

## Scope

Reports are especially useful for:

- the renderer sandbox, context isolation, preload bridge, and content security policy;
- IPC validation, path handling, and the aria2 JSON-RPC allowlist;
- the update checker and release asset validation;
- metadata handling for torrent and metalink files;
- release and website workflows.

Reports about upstream Electron, Chromium, aria2, or Linux distribution packages
should also go to the relevant upstream project.

## Security design

- The renderer runs sandboxed with context isolation and no Node.js integration.
- Every renderer IPC call is checked against an allowlist.
- aria2 is reachable only on loopback and requires a local random secret.
- The renderer is served under a strict content security policy.
- Release links are accepted only from this repository's GitHub release paths.
- Update AppImages are accepted only from this repository's release paths, must
  match the published SHA-256 checksum, and are never installed or launched
  automatically.
- SPATE collects no telemetry and has no accounts or remote services of its own.
