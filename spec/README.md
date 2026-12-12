# Kadrum specification (draft, protocol 1)

| Document | Covers |
|---|---|
| [manifest.md](manifest.md) | `kadrum.json`: identity, entry, presentation, input, capabilities, source and remix metadata |
| [host-protocol.md](host-protocol.md) | Messages between a game and its host |
| [sessions.md](sessions.md) | Session descriptors, leases, discovery and join |
| [verse.md](verse.md) | Publishing releases to Verse |
| [metrics.md](metrics.md) | Directory funnel stages and what each integration level can observe |
| [checks.md](checks.md) | `kadrum check` diagnostic codes and deployment profiles |

Conformance fixtures live in [`../conformance`](../conformance). An implementation conforms when it passes them.

## Three versions, kept separate

| Version | Where | Changes when |
|---|---|---|
| Protocol | `kadrum` in the manifest and every message | The manifest or message format changes incompatibly |
| Build digest | Computed: `kadrum digest <dir>` | Any byte of the export changes |
| Multiplayer compatibility | `multiplayer.compat` in the manifest | The game's network protocol changes incompatibly |

Updating the SDK, changing a texture, and breaking network compatibility are different events. Sessions match on `compat`, not on the digest.

## Capabilities

Names are lowercase, dot-separated (`storage`, `verse.objects`). Defined so far:

| Capability | Methods | Notes |
|---|---|---|
| `storage` | `get(key)`, `set(key, value)`, `remove(key)` | String values. Per game, per host. |
| `sessions` | `advertise(descriptor)`, `slots(id, used, max)`, `list(game, compat?)`, `get(id)`, `withdraw(id)` | See sessions.md. The host keeps leases alive. |
| `identity` | reserved | |

Hosts grant a capability only if they provide it. A game must handle every optional capability being absent.

## Budgets

| Property | Target | Enforced by |
|---|---|---|
| Core SDK size | ≤ 10 KiB gzip -9 | `pnpm build` fails above it |
| Mandatory backend requests from the SDK | 0 | No network code in `@kadrum/sdk` |
| SDK callbacks required per frame | 0 | API has none |
| Added startup vs. no integration | ≤ 50 ms p95 on a declared device profile | `pnpm bench`: met, see below |
| Service adapters | Loaded on first use | Lazy providers in `@kadrum/host` |

Startup overhead, `pnpm bench` (40 paired runs per mode, example game with the SDK vs. the same game with inline no-ops; navigation start → game script evaluated; headless Chromium 159, macOS arm64, loopback, no cache):

| Mode | Overhead p50 | Overhead p95 |
|---|---:|---:|
| Top-level | 4.7 ms | 37.7 ms |
| Embedded in `@kadrum/host` | 2.3 ms | 16.3 ms |

Includes the extra request for `kadrum.min.js`; bundling the SDK into the game removes it. One machine, loopback: not a mobile or network profile.
