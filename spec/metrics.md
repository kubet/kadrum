# Directory metrics

## Stages

Counted once per visit.

| Stage | Meaning |
|---|---|
| `impression` | Listing card ≥ 50 % visible |
| `outbound` | Clicked through to an external play URL |
| `launch` | Play requested |
| `loaded` | Game frame finished loading |
| `interactive` | Game sent `ready` |
| `gameplay-start` | Game sent `gameplay-start` |
| `continued` | 60 s of uninterrupted gameplay after `gameplay-start` |
| `complete` | Game sent `complete` |

## What each integration level can observe

| Creation | Observable stages |
|---|---|
| External URL | impression, outbound, availability checks |
| Hosted build without SDK | impression, launch, loaded |
| Hosted build with SDK | all |
| With sessions | plus session availability and join events |

Stages a creation cannot report are **unknown**, shown as such, never as 0.

## Reading the funnel

| Drop between | Usually means |
|---|---|
| impression → launch | Thumbnail, title or placement |
| launch → interactive | Build fails or loads slowly |
| interactive → gameplay-start | Controls or onboarding |
| gameplay-start → continued | The game itself |

Segment by device, traffic source, and build. Show sample sizes. Short games keep `complete` as their outcome instead of being judged on duration.

Published platform numbers measure different events (Poki: open → first `gameplayStart()`, 65 %+; CrazyGames: page visit → ≥ 1 min of play, 80 %+ for top performers). They are vendor guidance for their own audiences, not thresholds here. CrazyGames' Basic Launch needs ≥ 7 days and 500 plays; a new directory should start with curated discovery and qualitative feedback.
