# Installable, offline, good on phones

`kadrum pwa <export>` writes what installing needs: `manifest.webmanifest` (from `kadrum.json`; edit it freely afterwards), icons (rendered from `icon.svg`, placeholders without one), the head tags, and `sw.js`, which precaches every file of the export and serves it cache-first. Rerun it after every build; it only regenerates `sw.js` and fills in what is missing. The `pwa` profile fails on a stale `sw.js`.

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

- Never fetch from another origin. The checker lists every request a run made and fails `pwa` on any file missing offline.
- Version saved data (`{ v: 1, ... }`) so an update can read an older save.
- Updates: the new `sw.js` installs in the background and takes over on the next launch. Do not reload a running game to apply it.

## Check

```sh
kadrum pwa <export> && kadrum check <export> --profile kadrum,pwa --run --play
```

`pwa: service worker active, installable yes, offline load N ms`. `installable` is Chromium's own verdict. iOS installs from Safari's Share → Add to Home Screen and uses `apple-touch-icon.png`.
