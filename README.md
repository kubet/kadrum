# Kadrum

Coding agents make browser games that run anywhere from one folder: on their own, embedded in any Kadrum host, and installed as an offline app.

The test: **the same unchanged build runs standalone, inside Kadrum's host, inside a second host written only from the spec, and installed with the network off.**

```sh
kadrum new my-game                                        # playable, integrated, installable template
kadrum shots my-game                                      # capture covers and update kadrum.json
kadrum pwa my-game                                        # refresh the offline cache after edits
kadrum check my-game --profile kadrum,pwa --run --play    # both hosts, gameplay, installability, offline
kadrum publish my-game --directory https://kadrum.example # signed release: @<your-key>/my-game
```

Install outside the export with `npm install -D @kadrum/cli playwright-core` and run `npx playwright-core install chromium` if Chrome is not installed. For a local install use `npx kadrum` in place of `kadrum`. `kadrum skill` prints the guide.

Kadrum hosts static games only: a release is a folder of files served as is, at `play.<directory>/<id>/` (latest) and `play.<directory>/sha256-<digest>/` (pinned). Nothing a creator uploads runs on the server; games with their own backend are listed by URL.

## Layout

| Path | What |
|---|---|
| [`spec/`](spec) | Manifest, host protocol, signed names, sessions, metrics, check codes |
| [`conformance/`](conformance) | Manifest and protocol fixtures, plus an independent host written from the spec |
| [`packages/sdk`](packages/sdk) | `@kadrum/sdk`: game side. Standalone-first, 1.5 KiB gzip, no network |
| [`packages/host`](packages/host) | `@kadrum/host`: embeds a game, grants capabilities, records the launch timeline |
| [`packages/cli`](packages/cli) | `kadrum new / check / shots / pwa / publish / skill / serve / digest / report / inspect / init`, game template |
| [`packages/sessions`](packages/sessions) | Session descriptors, renewable leases, fetch handler, `sessions` capability |
| [`packages/directory`](packages/directory) | Directory: store pages (featured game, categories, game pages with screenshots and releases), signed publishing, builds by digest, funnel metrics, installable |
| [`skills/kadrum`](skills/kadrum) | Agent skill: create, PWA, diagnose, publish; engine notes |
| [`eval/`](eval) | Agents make games from one-paragraph briefs, with and without Kadrum; strict acceptance |
| [`e2e/`](e2e) | Browser end-to-end tests |
| [`examples/canvas-game`](examples/canvas-game) | Reference game, no build step |
| [`examples/3d-game`](examples/3d-game) | Glide: 3D canyon flyer in raw WebGL2, installable PWA, no build step |

## Develop

```sh
pnpm install && pnpm build        # build fails if the SDK exceeds 10 KiB gzip
pnpm test                         # unit + conformance (both hosts)
pnpm e2e                          # browser tests: both hosts, standalone, directory, sessions, checker
pnpm verify                       # all of the above + check the example
KADRUM_EVAL_AGENT="<agent command>" node eval/run.mjs --only runner   # agent eval (eval/README.md)
```

`kadrum` from a checkout: `node packages/cli/dist/bin.js`, or `pnpm link --global` in `packages/cli`. `--run` needs Chromium: `npx playwright-core install chromium`, or an installed Chrome.

For browser comparisons or slow headless rendering, set `KADRUM_BROWSER=chrome` (installed Chrome) or `KADRUM_BROWSER=chromium` (full Chromium). An explicit channel never falls back to another browser. Leave it unset for automatic selection.

Run a directory:

```sh
kadrum-directory serve --host 0.0.0.0 --game-origin https://play.example.com   # directory :4000, games :4001
KADRUM_ADMIN_TOKEN=... kadrum-directory serve                                  # curated: uploads need the token
```

Serve games from their own origin (a second hostname behind the proxy): same-origin games could script the directory.

## In a game

```js
import { kadrum } from './kadrum.min.js';
const k = kadrum({ id: 'my-game', optional: ['storage'] });
k.ready();                       // input works
k.gameplayStart();               // play began
k.on('pause', pause);
if ((await k.attached) && k.has('storage')) await k.call('storage', 'get', 'best');
```

## Status

| Piece | State |
|---|---|
| Manifest + host protocol 1, conformance | Fixtures pass on two hosts, including session restarts and hostile input |
| SDK + host | Startup overhead 4.7 ms p50 / 37.7 ms p95 ([spec](spec/README.md#budgets)) |
| `kadrum new` + `pwa` profile | Template passes kadrum, pwa and gamesnacks profiles: ready and gameplay in both hosts, installable, offline start |
| Directory | Store with categories, covers from pinned builds, signed names ([spec](spec/names.md)), uploads re-checked, public game origin |
| Sessions | Registry with hashed owner tokens; the provider recovers lost leases; no gameplay transport |
| Verse | `kadrum publish --verse` via the `verse` CLI, bound to the requested app name |
| Agent eval | 6/6 new games accepted with and without Kadrum tools: the gate does not separate the arms yet ([results](eval/README.md#results)) |
