---
name: kadrum
description: Make browser games that run anywhere from one build: top-level, embedded in any Kadrum host, and installed as an offline app (PWA). Use when asked to make, finish, fix or publish a web game, or to make a game installable, offline-capable or Kadrum-compatible.
---

# Kadrum

One export folder, no server code. The same files run top-level, inside `@kadrum/host`, inside any host that follows the host protocol, and as an installed app with no network.

## Start

```sh
kadrum new <dir>                                         # playable, integrated, installable template
kadrum check <dir> --profile kadrum,pwa --run --play     # passes as created
```

Then build the game in `<dir>`: recipes/create.md. Make it good on phones and offline: recipes/pwa.md. Something fails: recipes/diagnose.md. Ship it: recipes/publish.md.

A bundler or engine is fine when the game needs one (engines/vite.md, engines/godot.md, engines/unity.md); `kadrum check` and `kadrum pwa` then run on its output folder.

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

Before publishing: `description` and `categories` in `kadrum.json`, then `kadrum shots <export>` for screenshots, then `kadrum pwa <export>` again (recipes/publish.md).

If `kadrum` is not on PATH: `node <kadrum-repo>/packages/cli/dist/bin.js` after `pnpm build` there.
