# Create a game

1. `kadrum new <dir> --name "<Title>"`. Keep its structure: `index.html` (surface CSS), `game.js` (game, then platform code), `kadrum.min.js`, `kadrum.json`, `icon.svg`.
2. Replace the placeholder gameplay in `game.js`. Keep the platform section: sizing, frame loop with clamped `dt`, input, audio unlock, storage, host controls, `k.ready()`.
3. Design for both input kinds from the start: pointer/touch (big targets, no hover, no right-click) and keyboard. Declare them in `kadrum.json` `input`.
4. Draw an `icon.svg` that reads at 48 px: one shape, high contrast, no text. Delete the `icon-*.png` and `apple-touch-icon.png` files, then `kadrum pwa <dir>` renders new ones from it.
5. Save progress locally first (`localStorage`), and to host `storage` when granted.
6. Loop: change → `kadrum pwa <dir>` → `kadrum check <dir> --profile kadrum,pwa --run --play` → play it in `kadrum serve <dir>` at 390×844 and 1280×720.

Larger games: a Vite or engine project is fine. Set relative asset paths (engines/vite.md), run `kadrum pwa` on the build output after each build, and keep `kadrum.json` and `kadrum.min.js` in the output (Vite: put them in `public/`).
