# `kadrum check`

Every finding: `{code, severity, message, file?, line?, evidence?, fix?, profile?}`. `--json` prints them; exit code 1 when any is an error.

## Static

| Code | Severity | Finding |
|---|---|---|
| `export.missing` | error | Path is not a directory |
| `manifest.missing` | error (kadrum) / info | No `kadrum.json` |
| `manifest.*` | error / warning | See manifest.md |
| `material.*` | error | Optional `look/materials.json`: malformed data, unresolved surface, missing ramp or paint, duplicate room pass, out-of-range density or WebP over budget |
| `entry.missing` | error | Entry HTML not in export (case mismatch named) |
| `screenshot.missing` | error | A `screenshots` path is not in the export (case mismatch named) |
| `screenshot.format` | error | A screenshot's content is not the format its extension names (PNG, JPEG, WebP) |
| `screenshot.aspect` | warning | A PNG screenshot is not 16:9 (±1%); listings crop it |
| `asset.missing` | error (HTML/CSS) / warning (JS strings) | Referenced file not in export |
| `path.case-mismatch` | error | Reference matches a file only case-insensitively |
| `path.root-absolute` | warning | `/path` breaks under a sub-path |
| `path.outside-export` | error | Reference leaves the export folder |
| `module.bare-specifier` | error | Static `import … from 'pkg'` with no import map (dynamic `import()` is skipped: often a guarded Node branch) |
| `server.precompressed` | warning | `.br`/`.gz`/`.unityweb` need Content-Encoding headers |
| `sdk.absent` | info / warning | No SDK: host cannot see readiness or grant capabilities |
| `network.external` | info | External resource or network call |
| `network.insecure` | warning | `http://` or `ws://`: blocked as mixed content on HTTPS |
| `network.forbidden` | error | Same, under a profile that forbids network |
| `size.initial`, `size.total` | per profile | Over a budget |
| `size.initial-unverified` | info | Static estimate under budget, total over it |
| `pwa.groups`, `pwa.entry` | error | Invalid installation groups, missing controller or an entry dependency outside the small install |

HTML attributes (quoted or not), CSS `url()`/`@import`, JS module specifiers and workers resolve against their own file; other JS string literals that look like asset paths are a heuristic (warning) and resolve against the document or the script. Paths built at runtime are invisible statically; `--run` covers them.

For games using `@kadrum/sdk/materials`, export `kinds`, `materials`, `bases` (3 or 4 square WebPs per set), `ramps` (five sRGB hex stops), `sheets` (`file` and ordered `marks`), `heroes` (id → WebP path) and `surfaces` in `look/materials.json`. Paths are export-relative. `budgets` sets `texel` (px/m, ±30%), `base`, `sheet`, `hero` (maximum edge in pixels), `bytes` per image and `total` bytes. Authored `edition` map and relief use the hero limit.

Each surface names its `file`, `object`, `material` and optionally `ramp`, `period` (base repeat in metres), `room`, `decal` (`sheet.mark`) or `hero`. Rooms sharing a base need distinct sets of marks or hero paints. `check` reads the exported inventory and image headers, not game code; call `lintMaterials` with live observations during development to catch missing tags before export.

## Runtime (`--run`, `--url`)

Serves the export under a sub-path (`/kadrum-check/`), as portals and the directory do, and runs it in headless Chromium three ways: inside `@kadrum/host`, inside the independent host (`conformance/independent-host`), and top-level. Hosts and game are on different origins. `--play` then sends generic input (a visible start/play control, a centre click, Space, Enter, arrows) and waits for `gameplay-start`.

| Code | Severity | Finding |
|---|---|---|
| `runtime.error` | error | Uncaught exception |
| `runtime.console-error` | warning | `console.error` |
| `runtime.http-status` | error | Request to the game origin returned ≥ 400 |
| `runtime.request-failed` | error | Request to the game origin failed |
| `runtime.external-failed` | warning | Request to another origin failed (URL and reason given) |
| `runtime.mime` | error | `.wasm`/`.js`/`.css`/`.json` served with the wrong Content-Type |
| `runtime.embed-blocked` | error | X-Frame-Options or CSP `frame-ancestors` forbids embedding |
| `runtime.no-hello` | info | No SDK handshake: readiness unknown |
| `runtime.host-divergence` | error | Ready in one host but not the other: the build relies on behavior outside the spec |
| `runtime.no-gameplay` | warning | `--play`: generic input did not reach `gameplay-start` |
| `runtime.external` | info | URLs requested on other origins (any run) |
| `network.forbidden` (runtime) | error | Same requests, under a profile that forbids network |
| `runtime.not-ready` | warning | Handshake but no `ready()` |
| `runtime.game-error` | error / warning | Game reported an error (e.g. `capability_missing`) |
| `runtime.standalone-timeout` | error | Top-level load did not finish |

Measurements: `hello`, `ready`, `gameplay-start` in each host (ms from launch) and standalone `load`. Comments in JS and HTML are skipped by static scanning.

`size.install` reports uncompressed bytes for the initial installation (worker included), deferred groups, listing, and whole export. `firstPlay` in each local probe unions initial files with observed game and worker requests through `gameplay-start` (else `ready`, else the load probe). See `boundary` for the actual cut. `requestedBytes` counts requests including repeats, `workerBytes` the observable service worker subset, both valued at export file sizes, not compressed network traffic. `extra` names observed dependencies outside the entry installation; a grouped export must move them into the entry or delay their use. Screenshots count toward total even when not requested. Custom byte limits apply independently of platform guidance.

## Profiles

| Profile | Rule | Kind |
|---|---|---|
| `kadrum` | Manifest required | Kadrum |
| `web` | Structural checks only | — |
| `poki` | 5 MB initial, 8 MB total | Guidance (warning) |
| `crazygames` | 50 MB initial, 250 MB total; 20 MB initial for mobile homepage | Limits (error); eligibility (info) |
| `gamesnacks` | No external server or network calls | Restriction (error) |
| `pwa` | Installable and offline from any sub-path; 30 MB precache | Kadrum (error); size guidance (warning) |

## PWA (`--profile pwa`)

`kadrum pwa <export>` produces what these require. Static:

| Code | Severity | Meaning |
|---|---|---|
| `pwa.manifest` | error | No `<link rel="manifest">`, absolute href, missing or invalid file |
| `pwa.name`, `pwa.display` | error | No name; `display` that does not open as an app |
| `pwa.root-absolute` | error | `start_url` or `scope` absolute: the installed app breaks under a sub-path |
| `pwa.icons`, `pwa.icon-missing` | error | No 192 and 512 px raster icons, or listed icons missing |
| `pwa.service-worker` | error | No service worker registration |
| `pwa.sw-stale` | error | `sw.js` generated for other files: players keep the old build, new files miss offline |
| `pwa.viewport` | error | No viewport meta |
| `pwa.maskable`, `pwa.apple-touch-icon` | warning | Android and iOS home-screen icons fall back to poor defaults |
| `pwa.colors` | info | Splash and title bar fall back to white |

With `--run`, in a fresh browser profile:

| Code | Severity | Meaning |
|---|---|---|
| `pwa.sw-inactive` | error | No service worker active within 10 s |
| `pwa.not-installable` | error | Chromium's own installability errors (`Page.getInstallabilityErrors`) |
| `pwa.offline` | error | With the network off, the reload fails, or a same-origin request does |
| `pwa.incomplete` | error | `--play`: idle completion did not finish, or reported an error |

Figures as published by each platform, checked 2026-12-12. A Verse-connected build targeting GameSnacks needs an explicit decision; `--profile gamesnacks` surfaces it before publishing.
