# Installable, offline, good on phones

`kadrum pwa <export>` adds missing head tags, `manifest.webmanifest` and icons next to the entry HTML. It uses `icon.svg` with Chromium when available, otherwise generated icons. Edit the web manifest freely. After every build, rerun `pwa` to refresh `sw.js`; it precaches files under the entry folder except itself and listed screenshots. The `pwa` profile fails on a stale worker.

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
- Updates: the generated worker activates when the new cache is ready. Do not force a reload in the middle of play.

## Check

```sh
kadrum pwa <export> && kadrum check <export> --profile kadrum,pwa --run --play
```

`pwa: service worker active, installable yes, offline load N ms`. `installable` is Chromium's own verdict. iOS installs from Safari's Share → Add to Home Screen and uses `apple-touch-icon.png`.
