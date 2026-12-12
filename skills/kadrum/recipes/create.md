# Create a new game

1. Pick the smallest stack that fits: plain HTML + canvas + ES modules needs no build. `examples/canvas-game` is a complete reference (about 150 lines).
2. Write `kadrum.json` (spec/manifest.md) next to `index.html`. Declare `input` truthfully.
3. Copy `kadrum.min.js` from `@kadrum/sdk/min` beside `index.html` and import it. Call `ready()` when input works, `gameplayStart()`/`gameplayStop()` around play, handle `pause`/`resume`/`mute`/`unmute`.
4. Persist with `storage` when granted, `localStorage` otherwise (see example `loadBest`).
5. Use relative paths only. Keep everything inside the export folder.
6. `kadrum check <dir> --run --profile kadrum,poki` until PASS.
