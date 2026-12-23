# Kadrum

**Build static browser games that run anywhere from one folder** — standalone, embedded in a Kadrum store, installed as an offline PWA, or played from the couch on desktop, mobile, and Android TV with controllers.

[**Play live at kadrum.dev**](https://kadrum.dev) · [**Android TV / Stick APK**](https://kadrum.dev/apk) · [**Spec**](spec/README.md)

[![Kadrum Store](docs/hero.jpg)](https://kadrum.dev)

---

## Playable Examples

Every game below ships as a static export passing `kadrum check --profile kadrum,pwa --run --play` with keyboard, mouse, touch, and gamepad support:

| | Game | Stack & Highlights | Links |
|---|---|---|---|
| <img src="examples/bobsalt/public/screenshots/1.webp" width="140" alt="Bobsalt"> | **Bobsalt** | 3D sunlit island fishing · 13 species, Boiling Frenzies, shell tackle ledger | [Play](https://kadrum.dev/c/bobsalt) · [Source](examples/bobsalt) |
| <img src="examples/sunskipper/public/screenshots/1.webp" width="140" alt="Sunskipper"> | **Sunskipper** | 3D endless seaplane gauntlet · 360° barrel rolls, Star hangar, deep-house groove | [Play](https://kadrum.dev/c/sunskipper) · [Source](examples/sunskipper) |
| <img src="examples/afterglow-arcade/screenshots/1.webp" width="140" alt="Afterglow Arcade"> | **Afterglow Arcade** | Zero-build 2D monster-block breaker · boss waves, Teeth shop, procedural audio | [Play](https://kadrum.dev/c/afterglow-arcade) · [Source](examples/afterglow-arcade) |
| <img src="examples/volt-runner/screenshots/1.webp" width="140" alt="Volt Runner"> | **Volt Runner** | Zero-build zine stickman sprinter · rail grinds, crate stomps, Amps gear | [Play](https://kadrum.dev/c/volt-runner) · [Source](examples/volt-runner) |
| <img src="examples/rink-rivals/screenshots/1.webp" width="140" alt="Rink Rivals"> | **Rink Rivals** | Zero-build tabletop hockey · 5-rival circuit, 2P couch gamepad, Brass woodshop | [Play](https://kadrum.dev/c/rink-rivals) · [Source](examples/rink-rivals) |

Minimal starter templates live in [`examples/canvas-game`](examples/canvas-game), [`examples/3d-game`](examples/3d-game), and [`examples/touch-game`](examples/touch-game).

---

## Quick Start

```sh
npm install -D @kadrum/cli playwright-core
npx kadrum new my-game                                        # playable, installable template
npx kadrum shots my-game                                      # capture covers & update kadrum.json
npx kadrum pwa my-game                                        # generate icons, manifest & offline worker
npx kadrum check my-game --profile kadrum,pwa --run --play    # verify both hosts, gameplay & offline load
npx kadrum publish my-game --directory https://kadrum.dev     # signed release: @<key>/my-game
```

### In a game (`@kadrum/sdk`, 1.5 KiB gzip)

```js
import { kadrum } from './kadrum.min.js';

const k = kadrum({ id: 'my-game', optional: ['storage'] });
k.ready();
k.gameplayStart();
k.on('pause', pause);

if ((await k.attached) && k.has('storage')) {
  const best = await k.call('storage', 'get', 'best');
}
```

The same unchanged folder runs standalone, inside `@kadrum/host`, inside an independent host built from the spec, and offline after install. Releases are static files served from an isolated game origin (`play.<host>/<id>/` for latest and `play.<host>/sha256-<digest>/` for pinned builds).

---

## Architecture

| Path | Role |
|---|---|
| [`packages/sdk`](packages/sdk) | `@kadrum/sdk` — standalone-first game runtime, input/rig mechanics, zero network |
| [`packages/host`](packages/host) | `@kadrum/host` — iframe embedder, capability bridge, launch timeline |
| [`packages/cli`](packages/cli) | `kadrum` CLI (`new`, `shots`, `pwa`, `check`, `publish`, `serve`, `inspect`) |
| [`packages/directory`](packages/directory) | Store & static build server with TV/gamepad spatial navigation and `/apk` delivery |
| [`packages/sessions`](packages/sessions) | Renewable session leases and HTTP handler for multiplayer discovery |
| [`android/`](android) | Lightweight Android TV, Fire Stick & phone Leanback launcher pointing to Kadrum |
| [`spec/`](spec) · [`conformance/`](conformance) | Protocol 1 spec, manifest schema, signed names, and dual-host conformance fixtures |
| [`examples/`](examples) | Five full shipping games plus minimal 2D, 3D, and touch reference builds |

---

## Develop & Self-Host

```sh
pnpm install && pnpm build     # builds all packages & enforces the 10 KiB SDK gzip budget
pnpm test                      # unit + dual-host conformance suite
pnpm e2e                       # Playwright browser suite (hosts, standalone, directory, PWA)
pnpm verify                    # build + test + e2e + example checks
```

Run your own directory (serve games from a separate origin):

```sh
kadrum-directory serve --host 0.0.0.0 --game-origin https://play.example.com
KADRUM_ADMIN_TOKEN=... kadrum-directory serve   # require token for uploads
```

Build the lightweight Android TV / Stick APK (place at `<dataDir>/kadrum.apk` to serve at `/apk`):

```sh
KADRUM_URL=https://kadrum.dev/ ./android/build-apk.sh
```

---

## License

Code is licensed under the [Apache License 2.0](LICENSE). Under Section 6 of the license, the **Kadrum** name, sun-figure emblem, and brand artwork are not granted for trademark or branding use.
