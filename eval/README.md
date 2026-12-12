# Pilot: do the skill and the checker help?

6 games × 4 conditions × 3 attempts = 72 runs. Same spec, agent, prompt, time budget and acceptance in every run.

| Condition | Spec + SDK | Skill (`skills/kadrum`) | Checker (`kadrum` on PATH) |
|---|:-:|:-:|:-:|
| docs | ✓ | | |
| docs+skill | ✓ | ✓ | |
| docs+checker | ✓ | | ✓ |
| docs+skill+checker | ✓ | ✓ | ✓ |

Games ([pilot.json](pilot.json), pinned commits; `export` and `build` are relative to each game's `dir`): 2048 (vanilla DOM), Hextris (canvas), Clumsy Bird (melonJS), LittleJS Breakout (engine outside the example folder), Racing Game (R3F + Vite), Dodge the Creeps (Godot 4).

**Accepted** = the game's own build succeeds, and `kadrum check --run` passes on the export with `hello` and `ready` observed. Grading always uses the checker, whatever the condition.

## Run

```sh
pnpm build
node eval/run.mjs --dry-run                 # list the 72 runs
node eval/run.mjs --only 2048:docs          # one cell
node eval/run.mjs                           # everything; results in eval/results/*.jsonl
node eval/score.mjs eval/results/<file>.jsonl
```

Needs the agent CLI from `pilot.json` (default `claude`), git, Chromium for playwright-core, and Godot for the last game. Each run clones into `$TMPDIR/kadrum-eval/` (override with `KADRUM_EVAL_DIR`), outside this repo so agents can't read Kadrum's own files.

## Measured per condition

- Accepted runs within the budget
- Total cost of every attempt ÷ accepted runs
- Time to an accepted integration
- Build-system or dependency changes (anything beyond adding `@kadrum/sdk`)
- Human interventions and gameplay regressions: a reviewer fills `interventions` / `regressions` in the JSONL after playing each accepted build

`score.mjs` also lists the error codes failed runs stopped on, which shows where agents get stuck.
