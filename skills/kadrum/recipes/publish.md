# Publish

1. Listing: in `kadrum.json`, set `description` (one sentence, at most 160 characters, what the player does) and `categories` (1 to 3 of `action`, `arcade`, `puzzle`, `racing`, `sports`, `shooter`, `platformer`, `strategy`, `simulation`, `adventure`, `rpg`, `card`, `word`, `music`, `casual`). Write the description from the game itself, no superlatives.
2. Build, then `kadrum shots <export>`: it starts play at 1280x720 and saves up to three distinct WebP frames to `screenshots/`, listed in `kadrum.json`. It aims for 2, 4 and 6 seconds, trying later if frames look alike.
   - Does a build erase the export? Use `kadrum shots dist --save-to public` to also save the frames and listing order in the static folder your build copies. Both manifests must have the same game id. Keep `description` and `categories` in the source manifest.
   - Choose moments with `kadrum shots <export> --at 1.5,5,60` (up to six times in seconds from gameplay-start, captured earliest first). The clock steps through animation frames and timers; rendering and saving don't spend game time. External clocks such as streaming media aren't stepped.
   - The start gesture isn't repeated. For a hold, drag, release and key press, use `kadrum shots <export> --at 0.4,1.2,3 --input '0:down:640:360,0.5:move:800:360,1:up,2:press:Space'`. List events in time order; input runs before a shot at the same time. Use `seconds:click:x:y`, `down` or `move` with 1280x720 pixel coordinates, `seconds:up` to release, or `seconds:press:key`, `keydown` and `keyup` (e.g. `0:keydown:ArrowRight,1:keyup:ArrowRight`).
   - On gameplay-stop or complete, automatic capture keeps only earlier frames; a missed `--at` or no usable frame leaves existing shots untouched. Try earlier times or steer with `--input`. Without the SDK, timing starts after a centre click and the command can't detect game over.
   - Open the files. Put the best gameplay frame first in `screenshots` (the listing cover); drop title, empty or end screens. You can also supply your own 16:9 PNG, JPEG or WebP files (at most six). Screenshots aren't cached by the service worker.
3. `kadrum pwa <export>` (after `shots` and any edit to `kadrum.json`: otherwise `sw.js` is stale), then `kadrum check <export> --profile kadrum,pwa --run --play` until PASS.
4. Choose targets and check each: `kadrum check <export> --profile kadrum,pwa,poki,crazygames,gamesnacks`. A game that needs network can't target `gamesnacks`; say so instead of stripping features.
5. Ship:
   - Kadrum directory: `kadrum publish <export> --directory <url> --creator "<person or team>"`. Confirm the display credit with the publisher. For a curated directory, set `KADRUM_TOKEN` in the environment. Back up `~/.kadrum/key.pem` after the first publish. This private key owns the printed address `@<key>/<id>`; keep it secret and reuse it for updates.
   - Verse: `kadrum publish <export> --verse <app-name>` (needs `verse init app <app-name>` once).
   - Any static host: upload the export folder as is. It installs and plays offline from any sub-path.
6. Hand back: the address or URL, the digest, and any profile that fails.
