# `kadrum check`

Every finding: `{code, severity, message, file?, line?, evidence?, fix?, profile?}`. `--json` prints them; exit code 1 when any is an error.

## Static

| Code | Severity | Finding |
|---|---|---|
| `export.missing` | error | Path is not a directory |
| `manifest.missing` | error (kadrum) / info | No `kadrum.json` |
| `manifest.*` | error / warning | See manifest.md |
| `entry.missing` | error | Entry HTML not in export (case mismatch named) |
| `asset.missing` | error (HTML/CSS) / warning (JS strings) | Referenced file not in export |
| `path.case-mismatch` | error | Reference matches a file only case-insensitively |
| `path.root-absolute` | warning | `/path` breaks under a sub-path |
| `path.outside-export` | error | Reference leaves the export folder |
| `server.precompressed` | warning | `.br`/`.gz`/`.unityweb` need Content-Encoding headers |
| `sdk.absent` | info / warning | No SDK: host cannot see readiness or grant capabilities |
| `network.external` | info | External resource or network call |
| `network.forbidden` | error | Same, under a profile that forbids network |
| `size.initial`, `size.total` | per profile | Over a budget |
| `size.initial-unverified` | info | Static estimate under budget, total over it |

JS scanning is static: it sees string literals, not paths built at runtime. `--run` covers the rest.

## Runtime (`--run`, `--url`)

Runs the build top-level and inside `@kadrum/host` in headless Chromium, on different origins.

| Code | Severity | Finding |
|---|---|---|
| `runtime.error` | error | Uncaught exception |
| `runtime.console-error` | warning | `console.error` |
| `runtime.http-status` | error | Request to the game origin returned ≥ 400 |
| `runtime.request-failed` | error | Request to the game origin failed |
| `runtime.mime` | error | `.wasm`/`.js`/`.css`/`.json` served with the wrong Content-Type |
| `runtime.embed-blocked` | error | X-Frame-Options or CSP `frame-ancestors` forbids embedding |
| `runtime.no-hello` | info | No SDK handshake: readiness unknown |
| `runtime.not-ready` | warning | Handshake but no `ready()` |
| `runtime.game-error` | error / warning | Game reported an error (e.g. `capability_missing`) |
| `runtime.standalone-timeout` | error | Top-level load did not finish |

Measurements: embedded `hello`, `ready`, `gameplay-start` (ms from launch) and standalone `load`.

## Profiles

| Profile | Rule | Kind |
|---|---|---|
| `kadrum` | Manifest required | Kadrum |
| `web` | Structural checks only | — |
| `poki` | 5 MB initial, 8 MB total | Guidance (warning) |
| `crazygames` | 50 MB initial, 250 MB total; 20 MB initial for mobile homepage | Limits (error); eligibility (info) |
| `gamesnacks` | No external server or network calls | Restriction (error) |

Figures as published by each platform, checked 2026-12-12. A Verse-connected build targeting GameSnacks needs an explicit decision; `--profile gamesnacks` surfaces it before publishing.
