# Sessions

Session discovery finds a live room for a compatible release. It does not carry gameplay traffic.

## Descriptor

```json
{ "game": "studio.space-race", "build": "sha256:…", "compat": "7", "provider": "webrtc", "join": "room-91", "slots": { "used": 2, "max": 4 }, "region": "eu" }
```

`game`, `build`, `compat`, `provider`, `join` are required. Serialized size ≤ 1024 bytes. Compatibility is `game` + `compat`; `build` is recorded for diagnostics.

## Lease

| Step | Request | Sent |
|---|---|---|
| Advertise | `POST /sessions` | Full descriptor, once. Returns `{id, token, expiresAt, refreshMs}`. |
| Refresh | `POST /sessions/:id/refresh` + `Bearer token` | `{}` or `{slots}`. Every `refreshMs`. |
| Change | `PUT /sessions/:id` + `Bearer token` | Full descriptor, only when it changes. |
| Withdraw | `DELETE /sessions/:id` + `Bearer token` | On close. |
| Discover | `GET /sessions?game=&compat=` | Live, compatible, non-full sessions. |
| Recheck | `GET /sessions/:id` | Before joining. |

Defaults: refresh every 15 s, expire after 45 s without one. Both are starting points; tune them with data on background-tab throttling and real failures.

Joining clients recheck the session, then confirm availability with the session itself before committing.

## Why refresh is compact

10,000 rooms refreshed every 15 s is 667 updates/s. Resending a 1,000-byte descriptor each time is 57.6 GB/day of payload; a 200-byte refresh is 11.52 GB/day. Both exclude transport overhead and replication.

## Measuring joins

Report with game `event`s: `join-attempt`, `join-usable {ms, path: "direct"|"relay"}`, `join-failed {reason}`. Track join success, join-to-usable p50/p95, direct/relay share, relay bytes per player-hour, and separate cold launches from joins into an already-loaded game.

With WebRTC, `currentRoundTripTime` comes from STUN checks. Measure an application-level echo for gameplay-message latency.

Reference: `@kadrum/sessions` (`Registry`, `handler`, `sessionsProvider`).
