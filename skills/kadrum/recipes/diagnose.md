# Diagnose

Run `kadrum check <export> --profile kadrum,pwa --run --play --json`. Start with `diagnostics`: each has a `code`, `severity` and `message`, sometimes a file, line, evidence or suggested fix. Resolve errors first.

`kadrum report <export> --run --play` compares the static checks for every profile. Read **Unresolved** for runtime failures too. A game that needs network access can pass `kadrum` but fail `gamesnacks`.

If an animated export runs smoothly in a normal window but capture or startup stalls in the headless shell, try `KADRUM_BROWSER=chrome kadrum check <export> --run --play` with installed Chrome. `KADRUM_BROWSER=chromium` selects the full Chromium channel. Use the same selection for `shots`, `report` and custom icon rendering to compare like with like. Unset the variable to restore automatic selection.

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
| `runtime.no-gameplay` | A gesture didn't start play, or `gameplayStart()` was never called | After `ready()`, accept a tap, Space or Enter. The probe tries one control at a time and stops on `gameplay-start`; it doesn't keep playing. For later actions use `shots --input` (recipes/publish.md). |
| `runtime.host-divergence` | Only one host reached ready | Compare `runtime.embedded` and `runtime.independent`; use the SDK instead of reading host globals |
| `pwa.sw-stale`, `pwa.offline` | Files changed after `kadrum pwa`, or a request outside the export | `kadrum pwa <export>` after every build; bundle the file |
| `pwa.manifest`, `pwa.icons`, `pwa.not-installable` | Missing or absolute manifest/icon paths | `kadrum pwa <export>`; keep paths relative |

Re-run after each fix. If a build step generates your export, fix the source or build settings so the next build keeps the change.
