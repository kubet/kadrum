# Installable, offline, good on phones

`kadrum pwa <export>` adds missing head tags, `manifest.webmanifest` and icons next to the entry HTML. Edit the web manifest freely. After every build, rerun `pwa` to refresh `sw.js`; it precaches files under the entry folder except itself and listed screenshots. The `pwa` profile fails on a stale worker.

## Change the install icon

Put `icon.svg` next to the entry HTML. After changing it, run `kadrum pwa <export> --refresh-icons`. This **replaces** `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `apple-touch-icon.png`. Custom artwork needs Chromium; if rendering fails, the existing icons stay intact. For a built game, keep the SVG in the static source and run the command on the export.

If you supply your own PNGs, omit the flag. Plain `pwa` keeps existing PNGs and fills only missing sizes, using the SVG when possible or a generated play mark otherwise. The starter icon needs no browser.

## Start fast

- First load is everything precached: keep the export small. The `pwa` profile warns past 30 MB. Images: WebP or PNG-8, sized for the largest screen they appear on. Audio: Opus in WebM, or MP3, mono for effects. No source maps, no unused engine modules.
- Show something within a frame: draw the title screen before loading level assets.
- `k.ready()` when input works, not when every asset is decoded.

## Feel native

- The surface CSS from the template: `touch-action: none; overscroll-behavior: none; user-select: none` and a canvas of `100vw × 100dvh`. No page scroll, pinch zoom, pull-to-refresh or long-press menu.
- `viewport-fit=cover` plus `env(safe-area-inset-*)` padding for UI near the edges (notches, home indicator).
- Canvas size = CSS size × `devicePixelRatio`, capped at 2.
- Lock nothing: support portrait and landscape, or declare `presentation.orientation` in `kadrum.json` and show a "rotate" hint in the wrong one.
- Pause when `document.hidden`; resume on visible. Clamp `dt` so a backgrounded tab does not jump the simulation.
- Audio: create or resume the `AudioContext` on the first tap or key.
- Buttons at least 44 px; feedback on touch start, not release.

## Stay correct offline

- Keep dependencies local. `--run` reports external origins; the offline probe checks the reload and same-origin requests, not every level or player action.
- Version saved data (`{ v: 1, ... }`) so an update can read an older save.
- Publish the whole export without rewriting its files. On the next online visit, the generated worker checks `sw.js` and downloads a changed build before starting it. If offline or an upload is incomplete, players keep the last complete build. Open games are not reloaded.

## Check

```sh
kadrum pwa <export> && kadrum check <export> --profile kadrum,pwa --run --play
```

`pwa: service worker active, installable yes, offline load N ms`. `installable` is Chromium's own verdict. iOS installs from Safari's Share → Add to Home Screen and uses `apple-touch-icon.png`.
