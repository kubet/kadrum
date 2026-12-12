# Vite (Phaser, three.js, PixiJS, …)

- `vite.config.*`: `base: './'`, otherwise asset URLs are root-absolute (`path.root-absolute`).
- Strings that name `public/` files at runtime (`useGLTF('/models/x.glb')`, `url="/sounds/x.mp3"`) are never rewritten by Vite. Make them relative (`'models/x.glb'`): works on the dev server and under any sub-path.
- CSS in `src/` pointing at `public/`: `url(../textures/x.png)`, not `url(./textures/x.png)`.
- `kadrum.json` goes in `public/`. Export folder: `dist/`.
- `npm i @kadrum/sdk`, or vendor `kadrum.min.js` + `kadrum.min.d.ts` into `src/` (the `.d.ts` keeps `tsc` happy).
- Phaser: call `k.ready()` in the first interactive scene's `create()`; `this.load.setPath()` bases make bare file names in JS normal.
