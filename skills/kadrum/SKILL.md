---
name: kadrum
description: Create, check, repair or publish a browser game that runs standalone, embedded in a Kadrum host and installed offline as a PWA from the same export.
---

# Kadrum

One export folder, no server code. The same files run top-level, inside `@kadrum/host`, inside any host that follows the host protocol, and as an installed app with no network.

## Start

Use Node 22.18 or newer. If the CLI isn't on PATH, install it in a working folder **outside** the game export. Prefix the commands below with `npx` for a local install.

```sh
npm install -D @kadrum/cli playwright-core
npx playwright-core install chromium   # skip if Chrome is installed
npx kadrum new my-game
npx kadrum check my-game --profile kadrum,pwa --run --play
```

Edit `my-game/game.js` (recipes/create.md). Run `kadrum pwa my-game` after edits, then check again. Use `kadrum skill --path` to locate these recipes and the engine notes.

Existing project? Start with `kadrum inspect .`. Put `kadrum.json` where the build copies static files, e.g. `kadrum init public --id my-game` for Vite. Set `entry` relative to the export root. Run `pwa`, `check`, `shots` and `publish` on the **output** folder (engines/vite.md, engines/godot.md, engines/unity.md).

## Rules

- Gameplay never waits for a host. `await k.attached` only around optional features; every optional capability may be absent.
- Lifecycle: `k.ready()` once input works, `k.gameplayStart()` / `k.gameplayStop()` around active play, `k.complete(data)` at a real end. Honour `pause`, `resume`, `mute`, `unmute`.
- Play starts on a tap/click or Space/Enter, so players and the checker's `--play` probe can start it.
- Everything ships inside the export with relative paths: no CDNs, web fonts, analytics or ads.
- `kadrum pwa <export>` after every build. A stale `sw.js` serves players the previous build.
- Verify with the checker, not by reading code.

## Done when

```sh
kadrum check <export> --profile kadrum,pwa --run --play
```

prints PASS, ready and gameplay-start in both hosts, `installable yes`, and an offline load time. Then look at it: `kadrum serve <export>`, open it on a phone-sized viewport, play one round.

Before publishing: set `description` and `categories` in `kadrum.json`, run `kadrum shots <export>`, review the cover, then run `kadrum pwa <export>` and repeat the check. Keep your publishing key outside the export and back it up (recipes/publish.md).
