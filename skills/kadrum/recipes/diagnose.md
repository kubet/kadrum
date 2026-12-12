# Diagnose

Run `kadrum check <export> --run --json`. Each diagnostic has `code`, `file`, `line`, `evidence`, `fix`. Fix errors first, in this order:

| Code | Usual cause | Fix at the source, not in the export |
|---|---|---|
| `entry.missing` | Wrong export folder, or `entry` doesn't match | Point to the folder the build writes; correct `entry` |
| `path.case-mismatch` | `Hero.png` vs `hero.png` | Rename the file or the reference |
| `path.root-absolute` | `/assets/x.png`, Vite `base: '/'` | Relative paths; see engines/vite.md |
| `asset.missing` (JS) | Path built at runtime or file not copied | Confirm with `--run`; if `runtime.http-status` shows the 404, make the build copy it |
| `path.outside-export` | `../shared/x.js`, engine imported from the repo's `dist/` | Copy it into the export (keep the original), or bundle it |
| `module.bare-specifier` | Unbundled source shipped (`import 'three'`) | Ship the bundler's output, or add an import map |
| `network.insecure` | `http://` font/CDN | Switch to `https://` or bundle it |
| `runtime.mime` | Server sends HTML/octet-stream for `.wasm`/`.js` (often a 404 fallback page) | Fix server config or the path |
| `server.precompressed` | Unity Brotli/Gzip build | engines/unity.md |
| `runtime.embed-blocked` | `X-Frame-Options` / `frame-ancestors` | Allow the host origin |
| `runtime.not-ready` | `ready()` never called, or called before the SDK loads | Call it when the first screen accepts input |
| `runtime.game-error capability_missing` | `required` lists something the host lacks | Move it to `optional` and degrade, or pick a host that provides it |
| `network.forbidden` | External call under `gamesnacks` | Bundle the resource, or don't target that profile |
| `runtime.no-gameplay` | Play doesn't start on tap/Space/Enter, or `gameplayStart()` never called | Start on those inputs; call `gameplayStart()` when play begins |
| `runtime.host-divergence` | Works in one host only: relies on something outside the protocol | Compare the two hosts' messages (`--json`) |
| `pwa.sw-stale`, `pwa.offline` | Files changed after `kadrum pwa`, or a request outside the export | `kadrum pwa <export>` after every build; bundle the file |
| `pwa.manifest`, `pwa.icons`, `pwa.not-installable` | Missing or absolute manifest/icon paths | `kadrum pwa <export>`; keep paths relative |

Re-run after each fix. Never silence a check by editing the export folder directly: the next build overwrites it.
