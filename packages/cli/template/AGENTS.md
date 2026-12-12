# {{name}}

Plain HTML + JS canvas game, no build step: this folder is the export. Kadrum SDK vendored as `kadrum.min.js`.

## Loop

1. Change the game (`game.js`, new files next to it). Keep every path relative.
2. `kadrum pwa .` after every change: regenerates `sw.js`, the offline precache.
3. `kadrum check . --profile kadrum,pwa --run --play`

Done means PASS with ready and gameplay-start in both hosts, installable yes, and an offline load.

## Rules

- `k.ready()` once input works; `k.gameplayStart()` / `k.gameplayStop()` around active play; `k.complete(data)` at a real end.
- Start play on a tap/click or Space/Enter (the checker's `--play` probe uses those).
- No network: no CDNs, web fonts, analytics or ads. Bundle every asset into this folder.
- Touch and keyboard both work. Pause on `k.on('pause')` and when the page is hidden; silence on `k.on('mute')`.
- Keep the first load small: compress images (WebP), audio (Opus/MP3), lazy-load what the first minute does not need.
- `icon.svg` is the app icon; delete the `icon-*.png` and `apple-touch-icon.png` files and rerun `kadrum pwa .` after changing it.

More: `kadrum skill` prints the full guide.
