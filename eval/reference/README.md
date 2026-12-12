# Reference integrations

Five pilot games integrated by following `skills/kadrum`, kept as patches against the pinned commits. They are the answer key for the pilot and a harness test: `node eval/run.mjs --agent reference --only :docs --attempts 1` applies them in place of an agent.

Vendored files are not in the patches: `references.json` lists SDK destinations and other copies.

Harness check, 2026-12-12: all five accepted through `eval/run.mjs --agent reference` (clone at the pinned commit, apply, the game's own build, `kadrum check --play` in both hosts). Only Racing Game counts a build-system change (`vite.config.js`: `base: './'`).

| Game | Lines changed (excl. vendored) | Integration | Fixes the checker forced | Profiles |
|---|---|---|---|---|
| 2048 | +48, 3 files | Wraps `KeyboardInputManager#emit` and `HTMLActuator#message` | — | kadrum, poki, crazygames, gamesnacks |
| Hextris | +36 −1, 3 files | Watches global `gameState` once per frame; pause → game's own toggle | `http://` font → `https://` | kadrum, poki, crazygames; **gamesnacks fails** (Google Fonts, ads) |
| Clumsy Bird | +36, 3 files | Wraps melonJS `me.state.change`; pause/mute → `me.state` / `me.audio` | — | all four |
| LittleJS Breakout | +37 −3, 4 files | SDK calls in `gameInit`/`gameUpdate`; pause/mute → `setPaused`/`setSoundVolume` | Engine and favicon were outside the example folder: copied in, imports repointed | all four |
| Racing Game | +59 −21, 17 files | Store subscription; `reportReady()` when loading ends; mute → store `sound` | Vite `base: './'`; 13 `'/sounds/…'`-style runtime paths made relative; CSS `url()` to a missing path | kadrum, crazygames; poki warns (12.4 MB); **gamesnacks fails** (Draco decoder from gstatic.com, seen only at runtime) |

`kadrum check --run --play` on each, both hosts (ms from launch, one local run):

| Game | @kadrum/host ready | Independent host ready | Gameplay start (reference / independent) |
|---|---:|---:|---:|
| 2048 | 76 | 36 | 118 / 79 |
| Hextris | 709 | 764 | 2295 / 2246 |
| Clumsy Bird | 785 | 644 | 824 / 674 |
| LittleJS Breakout | 273 | 105 | 337 / 153 |
| Racing Game | 1049 | 800 | 1485 / 1098 |

## What integrating them taught

- **Hook what is looked up at call time.** 2048 binds `this.move` at construction, which can run before the integration module. Wrapping the prototype method silently did nothing; the `--play` probe caught it.
- **Global state written everywhere → watch it.** Hextris assigns `gameState` in a dozen places; a per-frame comparison in the integration file beats editing each.
- **Engines usually expose the hooks.** melonJS state changes, LittleJS `setPaused`, a zustand store: prefer those to DOM or input hacks.
- **A fixed export folder must be self-contained.** LittleJS examples load the engine from the repo's `dist/`. Copy in, keep the original.
- **Vite projects leak root-absolute paths twice:** `base` in the config, and hand-written `'/sounds/x.mp3'` strings for `public/` files that the bundler never sees.
- **Some network use is only visible at runtime.** Racing Game's Draco decoder URL is built by a library; only `--run` shows it, which decides GameSnacks eligibility.
