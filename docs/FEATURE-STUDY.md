# Feature study: Mister Download Manager, Gopeed, and qBittorrent

Date: 2026-12-23

This study compares three mature download managers with SPATE. The goal was not
to copy code, but to find out which capabilities are genuinely useful beside
SPATE's aria2 engine and which ones should stay out of scope. All three projects
are GPL-licensed (Mister Download Manager and Gopeed under GPL-3.0, qBittorrent
under GPL-2.0-or-later source / GPL-3.0-or-later binaries per its `COPYING`).
SPATE is now licensed under GPL-3.0-or-later as well; only documented behavior
and interface ideas were used, and no code from these projects was copied.

## What was inspected

- [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager):
  its [README](https://github.com/anefzaoui/misterdownloadmanager/blob/main/README.md),
  [torrent guide](https://github.com/anefzaoui/misterdownloadmanager/blob/main/docs/torrents.md),
  and [queue and scheduler guide](https://github.com/anefzaoui/misterdownloadmanager/blob/main/docs/queues-and-scheduler.md).
- [Gopeed](https://github.com/GopeedLab/gopeed): its
  [README](https://github.com/GopeedLab/gopeed/blob/main/README.md) and
  [documentation](https://gopeed.com/docs).
- [qBittorrent](https://github.com/qbittorrent/qBittorrent): its
  [project site](https://www.qbittorrent.org/), source preferences, and repository.
- SPATE's current renderer, main-process settings, download options, and bundled
  [aria2 manual](https://aria2.github.io/manual/en/html/aria2c.html) (version 1.37).

## What each project does particularly well

### Mister Download Manager

MDM is the closest in spirit to a classic desktop download manager, but with an
unusually complete feature set:

- Segment downloads, resume after crashes, refresh expired links, mirrors, and
  per-site rules for User-Agent, headers, connections, and proxies.
- Video and gallery downloads through yt-dlp and gallery-dl; HLS/DASH capture;
  partial archive preview and extraction.
- A full BitTorrent surface: selective files, priorities, renaming, web seeds,
  trackers, encryption, uTP, DHT, peer bans, recheck, share limits, a watched
  folder, and RSS feeds with rules.
- Queues with start/stop schedules, wake timers, and completion actions such as
  sleep, shutdown, exit, or running a file.
- Browser integration, link grabbing, categories by site, statistics, remote
  control, a CLI, an MCP server, and an aria2 RPC bridge.
- Accessibility work (keyboard operation, screen readers) and 87 languages.

### Gopeed

Gopeed is a modern Go/Flutter downloader whose strengths are protocol breadth
and automation:

- HTTP/FTP/HLS, BitTorrent/magnet, and ed2k; HLS segment merging.
- Full BitTorrent features including DHT, uTP, WebTorrent trackers, selective
  files, peer and piece statistics, and time/ratio seeding limits.
- JavaScript extensions, a bundled FFmpeg WebAssembly runtime, REST API, CLI,
  webhooks, post-download scripts, MCP, and browser integration.
- Custom headers and User-Agent, proxies, GitHub mirrors, notifications, and
  automatic archive extraction.
- A lightweight native UI and broad platform coverage (including web and Docker).

### qBittorrent

qBittorrent is the reference for a focused, advanced BitTorrent client:

- RSS feed support with regex download rules, and an integrated search engine.
- Sequential downloading, content selection, priorities, queueing, bandwidth
  scheduling, and detailed tracker/peer control.
- DHT, PEX, LSD, encryption, IP filtering, UPnP/NAT-PMP, port forwarding, IPv6,
  and a torrent creation tool.
- A full Web UI for remote control.
- Seeding limits, super-seeding, and per-torrent behavior settings.

## SPATE's baseline

SPATE already has the right foundation for a calm Linux download manager:

- aria2-backed HTTP(S), FTP, SFTP, BitTorrent, magnet, and Metalink downloads,
  segmented transfers, retries, and a resumable session.
- One queue with search, history, pause/resume, retry, reorder, reveal, clear,
  preflight checks, per-download HTTP/FTP/SFTP credentials, and an SFTP key.
- Category folders, editable through Settings, and a speed-limit scheduler.
- Notifications, tray behavior, clipboard watching, keyboard shortcuts, light/
  dark/system themes, diagnostics, and English/Arabic RTL support.
- A strict renderer boundary: context isolation, sandboxing, an allowlisted IPC
  and RPC surface, and redacted logs.

## Gap analysis and decisions

| Area                                                                             | Seen in                  | Fit with SPATE                                                                                               | Decision                                                                                                                                       |
| -------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Selective torrent files                                                          | MDM, Gopeed, qBittorrent | High; aria2 supports `select-file` live                                                                      | **Ship now** as a Files dialog on every torrent download.                                                                                      |
| Torrent watch folder                                                             | MDM, qBittorrent         | High; small, local, easy to understand                                                                       | **Ship now** with a two-scan stability check and a processed-file ledger.                                                                      |
| Proxy settings                                                                   | MDM, Gopeed, qBittorrent | High; aria2 has an HTTP proxy option                                                                         | **Ship now**, with credentials, a bypass list, and redaction. aria2 1.37 does not proxy BitTorrent peer connections or support SOCKS for HTTP. |
| Custom User-Agent                                                                | MDM, Gopeed              | High; one safe text value                                                                                    | **Ship now** in the same Network tab.                                                                                                          |
| Per-download speed limits                                                        | MDM, qBittorrent         | High; aria2 has the options                                                                                  | **Ship now** in the Add dialog's advanced section.                                                                                             |
| Seed ratio limit                                                                 | MDM, Gopeed, qBittorrent | High; aria2 has the option                                                                                   | **Ship now** beside the seed-time control.                                                                                                     |
| RSS feeds and rules                                                              | MDM, qBittorrent         | High, but a sizable feature: XML/Atom parsing, filtering, state, and UI                                      | Defer; good next release candidate.                                                                                                            |
| Per-file priorities and sequential download                                      | MDM, Gopeed, qBittorrent | aria2's `select-file` covers inclusion, but it has no libtorrent-style priority or sequential API            | Defer until an engine capability exists.                                                                                                       |
| Torrent network pane (DHT, PEX, LSD, encryption, max peers, port)                | MDM, Gopeed, qBittorrent | Medium; aria2 supports most options, but changes need careful apply/restart semantics                        | Defer to a focused torrent-network release.                                                                                                    |
| Tracker editing and peer details                                                 | MDM, Gopeed, qBittorrent | Medium; aria2 exposes peers, servers, and tracker options                                                    | Defer; a natural companion to the torrent network pane.                                                                                        |
| Mirrors and site rules                                                           | MDM                      | Medium; aria2 supports multiple URIs and per-download options, but the UI needs grouping and rule management | Defer; custom headers and mirrors belong together.                                                                                             |
| Archive extraction                                                               | MDM, Gopeed              | Medium; would add external tools or bundled code                                                             | Defer; keep the downloader small and predictable.                                                                                              |
| Browser extension, remote Web UI, REST API, MCP                                  | MDM, Gopeed, qBittorrent | High development and security surface                                                                        | Defer; use the existing local aria2 RPC as the starting point.                                                                                 |
| Queue start/stop scheduler, wake/sleep/shutdown                                  | MDM, qBittorrent         | Medium; OS-specific and easy to get wrong                                                                    | Defer; speed scheduling already covers the common bandwidth case.                                                                              |
| Torrent creation, search engine, statistics, debrid, video extraction, HLS, ed2k | qBittorrent, MDM, Gopeed | Outside SPATE's current aria2 role or too large for this pass                                                | Not planned for this release.                                                                                                                  |

## What shipped in this release

### Torrent files dialog

Every torrent row now has a **Select files** action. It reads the current file
list from aria2, shows sizes, supports filtering, select-all/none, and requires
at least one selected file. The selection is sent with
`aria2.changeOption({"select-file": ...})`, which aria2 also accepts on an
active torrent; aria2 restarts the transfer internally and keeps completed
pieces. The dialog is read again from aria2 when reopened, so the choice is
persistent. This works for local `.torrent` files, `.torrent` links, and magnets
once metadata is available.

### Watch folder

Settings → General now has a Torrent watch folder and an optional category
destination. New `.torrent`, `.metalink`, and `.meta4` files are added
automatically. A file must show the same size and modification time on two
consecutive scans before it is read, so a browser writing it cannot hand the app
a half-written descriptor. Processed files are remembered in a small state file
and are added again only when they change. SPATE never moves or deletes them.

### Network controls

Settings → Network adds an HTTP(S) proxy URL, optional proxy username and
password, a no-proxy list, and a custom User-Agent. They are written into the
engine's start arguments and also applied live with
`aria2.changeGlobalOption` for new connections. Proxy credentials are kept in
the separate fields, never accepted inside the URL, and redacted from both the
engine argument log and aria2's output.

aria2 1.37's HTTP proxy applies to HTTP/HTTPS/FTP/SFTP traffic and to HTTP
trackers; it does not proxy BitTorrent peer connections. SOCKS is not supported
for HTTP-family downloads. The UI says this explicitly through the hint rather
than pretending otherwise.

### Per-download limits

The Add dialog's advanced section has optional KB/s download and upload caps.
They are passed as `max-download-limit` and `max-upload-limit` and combine with
the global speed limits and schedule.

### Seed ratio

Settings → Speed now has a seed-ratio limit beside the existing seed time.
aria2 stops seeding at whichever limit is reached first. The existing seed time
of 0 still disables seeding; 0 ratio means no ratio limit. The engine argument
and every new download use the same value.

## Verification

- Unit/component coverage covers proxy URL normalization, settings coercion,
  redaction, the watch-folder scanner, per-download limit options, and the new
  dialog.
- Electron + real aria2 end-to-end tests cover selective torrent files, a
  watch-folder torrent, an HTTP download through a real local proxy, a custom
  User-Agent observed by the HTTP server, and the existing torrent-link,
  history, retry, clipboard, and accessibility scenarios.
- The new Settings tabs and the torrent-files dialog are included in the axe
  accessibility pass.

## Next candidates

1. **RSS feeds with auto-download rules** — the biggest remaining item from
   qBittorrent and MDM. Feed fetching belongs in the main process with the same
   SSRF/redirect/size discipline as the torrent inspector.
2. **Torrent network pane** — DHT, PEX, LSD, encryption, max peers, and listen
   port, with a clear "applies to new connections" model.
3. **Tracker and peer details** — edit trackers, inspect peers, and copy magnet
   links, built on aria2's existing RPC methods.
4. **Local API / browser handoff** — start with a documented loopback API or
   native messaging bridge rather than an open remote UI.
5. **Custom headers and site rules** — only after a careful redaction and
   allowlist design for header values.
