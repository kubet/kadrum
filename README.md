# Kadrum

An agent takes an existing browser game, integrates it, and publishes a working creation. The game keeps its engine, build system and hosting options.

The test: **the same unchanged build runs standalone, inside Kadrum's host, and inside a second host implemented independently from the spec.**

## Layout

| Path | What |
|---|---|
| [`spec/`](spec) | Manifest, host protocol, sessions, Verse profile, metrics, check codes |
| [`conformance/`](conformance) | Manifest and protocol fixtures, plus an independent host written from the spec |
| [`packages/sdk`](packages/sdk) | `@kadrum/sdk`: game side. Standalone-first, 1.3 KiB gzip, no network |
| [`packages/host`](packages/host) | `@kadrum/host`: embeds a game, grants capabilities, records the launch timeline |
| [`packages/cli`](packages/cli) | `kadrum inspect / init / check / report / digest / serve / publish` |
| [`packages/sessions`](packages/sessions) | Session descriptors, renewable leases, fetch handler, `sessions` capability |
| [`packages/directory`](packages/directory) | Creation directory: URLs and builds, releases, launch health, funnel metrics |
| [`skills/kadrum`](skills/kadrum) | Agent skill: entry, 4 task recipes, engine notes |
| [`eval/`](eval) | 6 games × 4 conditions × 3 attempts pilot, plus the [baseline](eval/baseline.md) on unmodified games |
| [`e2e/`](e2e) | Browser end-to-end tests |
| [`examples/canvas-game`](examples/canvas-game) | Reference game, no build step |
| [`docs/strategy.md`](docs/strategy.md) | Why, competitors, sources |

## Use

```sh
pnpm install && pnpm build        # build fails if the SDK exceeds 10 KiB gzip
pnpm test                         # unit + conformance (both hosts)
pnpm verify                       # build + unit + e2e + check the example
pnpm e2e                          # browser tests: both hosts, standalone, directory funnel, sessions, checker
pnpm bench                        # SDK startup overhead, paired runs
pnpm demo                         # same build in @kadrum/host and the independent host
```

```sh
kadrum inspect ./my-game                          # engine, build, export folder, recipe
kadrum init ./my-game/public                      # kadrum.json
kadrum check ./my-game/dist --run --play          # static + runtime in both hosts + generic play probe
kadrum check ./my-game/dist --profile poki,crazygames,gamesnacks
kadrum report ./my-game/dist --run > RELEASE.md   # release report
kadrum-directory serve                            # directory on :4000, games on :4001
kadrum publish ./my-game/dist --directory http://127.0.0.1:4000/
kadrum publish ./my-game/dist --verse my-game     # via the verse CLI
```

In the game:

```js
import { kadrum } from '@kadrum/sdk';
const k = kadrum({ id: 'studio.my-game', optional: ['storage'] });
k.ready();                       // input works
k.gameplayStart();               // play began
k.on('pause', pause);
if ((await k.attached) && k.has('storage')) await k.call('storage', 'get', 'best');
```

`--run` needs Chromium: `npx playwright-core install chromium`, or an installed Chrome.

## Status

| # | Piece | State |
|---|---|---|
| 1 | Versioned manifest + host protocol, conformance fixtures | Draft 1, fixtures pass on two hosts |
| 2 | Reference SDK + host, standalone-first | Done; startup overhead 4.7 ms p50 / 37.7 ms p95 ([spec](spec/README.md#budgets)) |
| 3 | Agent skill + `inspect`/`check` | Done; 5 real games integrated with it ([reference](eval/reference)); paid agent pilot not yet run |
| 4 | Directory (URLs + builds, defined analytics) | Server with HTTP publishing (`kadrum publish --directory`), JSON storage |
| 5 | Verse publishing | Wraps `verse deploy`; resolution waits on Verse docs |
| 6 | Session discovery | Spec + registry; no gameplay transport |

**First release gate:** six existing games across different stacks, unchanged builds working in two independent hosts, measured integration cost, real players reaching a usable game.

Progress: 5 of 6 games (vanilla DOM, canvas, melonJS, LittleJS, R3F + Vite) reach ready and gameplay in both hosts; the Godot game needs Godot installed. Integration cost by agents and real players: not measured yet.
