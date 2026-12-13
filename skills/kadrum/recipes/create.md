# Create a game

For a playable 3D starting point use `kadrum new <dir> --template 3d`. See [movement and cameras](mechanics.md) for action input, first- and third-person rigs, settings and saves.

1. `kadrum new <dir> --name "<Title>"`. Keep its structure: `index.html` (surface CSS), `game.js` (game, then platform code), `kadrum.min.js`, `kadrum.json`, `icon.svg`.
2. Replace the placeholder gameplay in `game.js`. Keep the platform section: sizing, frame loop with clamped `dt`, input, audio unlock, storage, host controls, `k.ready()`.
3. Design for both input kinds from the start: pointer/touch (big targets, no hover, no right-click) and keyboard. Declare them in `kadrum.json` `input`.
4. Draw an `icon.svg` that reads at 48 px: one shape, high contrast, no text. Run `kadrum pwa <dir> --refresh-icons` to replace the four install PNGs from it. Omit the flag to keep hand-drawn PNGs.
5. Save progress locally first (`localStorage`), and to host `storage` when granted.
6. Loop: change → `kadrum pwa <dir>` → `kadrum check <dir> --profile kadrum,pwa --run --play` → play it in `kadrum serve <dir>` at 390×844 and 1280×720.

## Integrate an existing game

For a bundler, install `@kadrum/sdk` and import from it. For a plain export, copy `kadrum.min.js` from a fresh `kadrum new` game next to the entry HTML. Match the id and capabilities in `kadrum.json`:

```js
import { kadrum } from './kadrum.min.js';
const k = kadrum({ id: 'my-game', optional: ['storage'] });
k.on('pause', pause);
k.on('resume', resume);
k.ready(); // after installing input handlers
```

Call `k.gameplayStart()` when a round begins and `k.gameplayStop()` when it pauses or ends. See recipes/diagnose.md for check failures.
