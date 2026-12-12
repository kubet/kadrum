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
node eval/run.mjs                        # every task × condition, 3 at a time
node eval/run.mjs --only runner:kadrum   # one
```

Agent and model: `eval/tasks.json` (default `omp`, `gpt-6.2-sol`, 30 min per run, killed with its process group after that). Games are made outside the repo with a restricted PATH. Each run keeps the game, the transcript (tokens, cost), `check.json` and screenshots under `eval/results/<stamp>/`.

## Results

Not run yet.
