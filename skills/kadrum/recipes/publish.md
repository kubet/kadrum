# Publish

1. Listing: in `kadrum.json`, set `description` (one sentence, at most 160 characters, what the player does) and `categories` (1 to 3 of `action`, `arcade`, `puzzle`, `racing`, `sports`, `shooter`, `platformer`, `strategy`, `simulation`, `adventure`, `rpg`, `card`, `word`, `music`, `casual`). Write the description from the game itself, no superlatives.
2. Build, then `kadrum shots <export>`: it plays the game at 1280x720 and saves up to three distinct WebP frames from the first 6 s to `screenshots/`, listed in `kadrum.json` `screenshots`. For later moments (a boss, the finale, a new area): `kadrum shots <export> --at 5,60,110` (seconds into play). Screenshots are not cached by the service worker. The first is the cover in listings. Open them: put the best gameplay frame first in `screenshots` and drop game-over, title or empty frames. If none show play, start play on a click or Space/Enter, or replace them with your own 16:9 PNG, JPEG or WebP files (at most 6). With a bundler, put `description` and `categories` in the `kadrum.json` the build copies (Vite: `public/`); `shots` writes into the export, so run it after every build.
3. `kadrum pwa <export>` (after `shots` and any edit to `kadrum.json`: otherwise `sw.js` is stale), then `kadrum check <export> --profile kadrum,pwa --run --play` until PASS.
4. Choose targets and check each: `kadrum check <export> --profile kadrum,pwa,poki,crazygames,gamesnacks`. A game that needs network can't target `gamesnacks`; say so instead of stripping features.
5. Ship:
   - Kadrum directory: `kadrum publish <export> --directory <url> --creator "<person or team>"`. Confirm the display credit with the publisher. For a curated directory, set `KADRUM_TOKEN` in the environment. Back up `~/.kadrum/key.pem` after the first publish. This private key owns the printed address `@<key>/<id>`; keep it secret and reuse it for updates.
   - Verse: `kadrum publish <export> --verse <app-name>` (needs `verse init app <app-name>` once).
   - Any static host: upload the export folder as is. It installs and plays offline from any sub-path.
6. Hand back: the address or URL, the digest, and any profile that fails.
