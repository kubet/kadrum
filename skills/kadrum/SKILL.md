---
name: kadrum
description: Integrate an existing or new browser game with Kadrum without changing its engine, build system or hosting. Use when asked to make a web game Kadrum-compatible, add kadrum.json or @kadrum/sdk, fix a game that fails in a host or portal, or publish a game build to Kadrum or Verse.
---

# Kadrum

Goal: the game's existing export runs unchanged top-level, inside `@kadrum/host`, and inside any host that follows `spec/host-protocol.md`.

## Rules

- Keep the engine, bundler, scripts and dependencies. Add only: `kadrum.json`, `@kadrum/sdk` (or `kadrum.min.js`), and calls to it.
- Gameplay must never wait for a host. Use `await k.attached` only around optional features.
- Treat every optional capability as possibly absent.
- Verify with the checker, not by reading code.

## Start

```sh
kadrum inspect <project>      # engine, build command, export folder, static folder, recipe
```

Then open exactly one recipe:

| `recipe` | File | When |
|---|---|---|
| `create` | recipes/create.md | No game yet |
| `adopt` | recipes/adopt.md | Game exists, no manifest or SDK |
| `diagnose` | recipes/diagnose.md | Something fails or `kadrum check` reports errors |
| `publish` | recipes/publish.md | Integrated; ship a release |

Load an engine note only if `inspect` reports that engine: engines/vite.md, engines/unity.md, engines/godot.md.

## Done when

```sh
<build command>
kadrum check <export-dir> --run --play     # PASS: ready in both hosts, gameplay reached
```

If `kadrum` is not on PATH, run `pnpm build` in the Kadrum repo and use `node <kadrum>/packages/cli/dist/bin.js`. If that is unavailable, check by hand: entry HTML exists, all referenced paths are relative and exist with exact case, `kadrum.json` matches spec/manifest.md, and the game loads with no console errors both top-level and in an iframe served from another origin.
