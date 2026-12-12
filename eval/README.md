# Agent eval: new games

An agent gets a one-paragraph brief and an empty folder. Two conditions:

- **kadrum**: the `kadrum` CLI on PATH (`kadrum skill`, `kadrum new`, `kadrum check`).
- **bare**: the same requirements in prose plus the protocol and manifest specs; no tools.

Accepted only if all hold, judged by the same checker for both conditions:

1. `kadrum check --profile kadrum,pwa --run --play` passes;
2. ready in `@kadrum/host` and in the independent host;
3. gameplay-start in both hosts after generic input (tap, Space, Enter, arrows);
4. Chromium reports the game installable, and it loads with the network off;
5. top-level, the screen changes under input (screenshots at 390×844 and 1280×720 are kept).

```sh
KADRUM_EVAL_AGENT="<agent command>" node eval/run.mjs                        # every task × condition, 3 at a time
KADRUM_EVAL_AGENT="<agent command>" node eval/run.mjs --only runner:kadrum   # one
```

Agent: the command in `KADRUM_EVAL_AGENT` (prompt as its last argument, JSON-lines transcript on stdout), 30 min per run (`eval/tasks.json`), killed with its process group after that. Games are made outside the repo with a restricted PATH. Each run keeps the game, the transcript (tokens, cost), `check.json` and screenshots under `eval/results/<stamp>/`.

## Results

2026-12-12, commit `ef00694`, one coding agent, one attempt each:

| Task | Condition | Accepted | Minutes | Tokens | Cost reported by the agent ($) | Export size |
|---|---|---|---:|---:|---:|---:|
| breakout | bare | yes | 9.2 | 0.83 M | 0.35 | 36 kB |
| breakout | kadrum | yes | 9.8 | 0.98 M | 0.43 | 60 kB |
| hockey | bare | yes | 7.6 | 0.47 M | 0.29 | 38 kB |
| hockey | kadrum | yes | 8.4 | 1.07 M | 0.44 | 74 kB |
| runner | bare | yes | 8.2 | 0.48 M | 0.28 | 30 kB |
| runner | kadrum | yes | 8.1 | 1.55 M | 0.40 | 40 kB |

Total reported cost $2.18.

- **The gate is saturated.** 6/6 accepted. With the protocol spec as text, this model writes its own protocol client, web manifest, icons and service worker that pass the same checks in both hosts and offline. Screenshots show six finished, playable games.
- **The tooling arm used about twice the tokens** (median 1.07 M vs 0.48 M) for the same outcome: it reads the guide, replaces the template, and reruns the runtime checker.
- So for a strong agent, the spec and the checker as a judge are what matter; `kadrum new` and the skill are not yet shown to help. Next measurements that can separate the arms: hidden checks neither arm runs (update after a rebuild, sub-path install, pause on hide, frame time on a throttled CPU, size budget), harder briefs (assets, multiplayer sessions), and smaller models.
