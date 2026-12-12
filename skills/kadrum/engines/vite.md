# Vite (Phaser, three.js, PixiJS, …)

- `vite.config.*`: `base: './'`, otherwise asset URLs are root-absolute (`path.root-absolute`).
- Files in `public/` are referenced at runtime as `/name`; with `base: './'` write them as `./name` or import them so Vite rewrites the URL.
- `kadrum.json` goes in `public/`. Export folder: `dist/`.
- `npm i @kadrum/sdk`, import in `main.*`.
- Phaser: call `k.ready()` in the first interactive scene's `create()`; `this.load.setPath()` bases make bare file names in JS normal.
