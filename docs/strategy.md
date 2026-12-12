> Focus since 2026-12-12: games made new by agents (`kadrum new`), installable and offline (PWA), published under signed names. Adopting existing projects is no longer a goal; the analysis below is kept as written.

# Strategy

Kadrum first proves one thing: **an agent can take an existing browser-game project, integrate it, and publish a working creation while keeping its engine, build system and hosting options.** Instructions, protocol, Verse integration and directory all serve that.

## Competitors

- **Remix** is closest: `remix.json`, `AGENTS.md`, SDK, publishing. Its Desktop workflow owns compilation (no `package.json`, bundler config or vendored engine) and scans literal asset paths at publish, so dynamically built paths can work in preview and fail in production. Kadrum's opening: adopt ordinary projects and their existing exports. [docs](https://remix.gg/docs/project-structure)
- **Playgama Bridge** already covers 20+ platforms engine-independently, with MCP agent integration. "Works with any engine" alone is taken. [repo](https://github.com/playgama/bridge)

## Agent instructions need executable feedback

| Study | Result |
|---|---|
| SkillsBench v4 (87 tasks, 18 model/harness configs) | Curated skills: 33.9% → 50.5% average pass rate (+16.6 pp). Focused skills (≤ 3 modules) beat exhaustive bundles. |
| ETH Zürich, Evaluating AGENTS.md v2 | LLM-generated repo instructions: +20–23% inference cost, no significant success gain. |

Source: [arXiv 2602.12670](https://arxiv.org/abs/2602.12670).

Different tasks and formats; neither shows a Kadrum-specific effect. Together they argue for small targeted instructions whose value is measured: see [`eval/`](../eval).

## SDK size reference

Measured 2026-12-12, single files, gzip -9:

| Artifact | Size |
|---|---:|
| [Remix SDK 0.26.0](https://cdn.jsdelivr.net/npm/@remix-gg/sdk@0.26.0/dist/index.min.js) | 22.2 KiB |
| [Playgama CDN core](https://bridge.playgama.com/v2/stable/playgama-bridge.js) | 52.3 KiB (platform adapter loads separately) |
| [Playgama 2.5.3 full npm browser bundle](https://registry.npmjs.org/@playgama/bridge/-/bridge-2.5.3.tgz) | 112.5 KiB |
| `@kadrum/sdk` 0.1.0 | 1.3 KiB (`pnpm build` prints it) |

Playgama does more; the comparison is about what a minimal core costs.

## Startup failure to avoid

CrazyGames' HTML5 SDK waits 7 s on unrelated domains before disabling itself. [docs](https://docs.crazygames.com/sdk/intro/) Kadrum's standalone mode resolves immediately; host attachment is asynchronous; required services fail explicitly.

## Portal constraints

| Destination | Constraint | Kind |
|---|---|---|
| Poki | 5 MB initial, 8 MB total | Guidance [docs](https://developers.poki.com/guide/web-engine) |
| CrazyGames | 50 MB initial (20 MB for mobile homepage), 250 MB total | Limits |
| GameSnacks | No external server/network calls | Restriction |

## Verse

Verse stores apps as folders by content hash under signed names. [docs](https://www.versemesh.org/docs/how-it-works) Kadrum adds game metadata, host contract and session conventions. Object-path latency and limits: [spec/verse.md](../spec/verse.md). [objects](https://www.versemesh.org/docs/objects)

Order: release identity and distribution first; persistence and sessions through explicit adapters; gameplay transport benchmarked separately.

## Directory

The useful record is more than a thumbnail: playable release, creator, controls and device requirements, source, remix lineage and permissions, release history, launch health, live sessions. Adoption is progressive and unknown measurements stay unknown: [spec/metrics.md](../spec/metrics.md).

Platform benchmarks measure different events: Poki 65%+ open → first `gameplayStart()`, 5+ min average playtime [docs](https://developers.poki.com/guide/reading-results); CrazyGames 80%+ page visit → ≥ 1 min play for top performers, 10–15% D1 retention for strong games. [docs](https://docs.crazygames.com/resources/data-dictionary/) CrazyGames' Basic Launch needs ≥ 7 days and 500 plays, stopping at 21 days without enough traffic. [docs](https://docs.crazygames.com/resources/basic-launch-metrics/)

## Ship order

1. Versioned manifest and host protocol, with independent compatibility fixtures
2. Tiny reference SDK and host, standalone-first
3. Agent skill plus `inspect` / `check`, evaluated against existing projects
4. Directory accepting external URLs and exported builds, with defined analytics
5. Verse publishing adapter reusing its app identity and content model
6. Session discovery, once descriptor, expiry, compatibility and join are specified

**First release gate:** six existing games, several stacks, unchanged builds working across two independent hosts, measured integration cost, real players reaching a usable game.
