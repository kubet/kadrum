# Verse profile

Verse stores an app as a folder of files by hash under a signed name, `@<key>/<name>`. Kadrum directories implement that naming model themselves ([names.md](names.md)); this page covers publishing to Verse itself.

## Integration points

| Point | Use | Status |
|---|---|---|
| Publish a creation | Resolve identity, fetch a specific release | `kadrum publish <dir> --verse <name>` |
| Advertise a session | Find a room for a compatible release | Registry runs anywhere a fetch handler runs; Verse objects are a candidate host |
| Request a capability | Explicit storage, compute, identity, networking | Through host providers, loaded on first use |

A single-player game only needs the first.

## Publishing

1. `verse init app <name>` once; the owning key is stored in `~/.verse/id/<name>.txt`.
2. `kadrum publish <export-dir> --verse <name> [--registry host:port]` runs `kadrum check`, then `verse deploy <export-dir>`.
3. The release record `{address, id, version, digest, protocol, multiplayerCompat, publishedAt}` is appended to `.kadrum/releases.jsonl`.

Redeploying updates the same `@<key>/<name>` address. The digest in the release record pins which build an address served at a point in time. The export already contains `kadrum.json`, so Verse clients get the manifest with the files.

## Using Verse objects for state

Documented properties (Verse testnet, December 2026):

| Property | Value |
|---|---|
| Object call on network hosts | 350–600 ms |
| First call, fetching the class | 2.2 s |
| Object call to a laptop through a relay | 1.9–2.3 s |
| Public state cap | 4 MiB, JSON |
| WebSockets | Not exposed |

These are for the verified object execution path, not a direct gameplay connection. They fit persistence and session listings, not per-frame traffic. `Registry.snapshot()` / `restore()` give JSON state for an object; 4 MiB holds a few thousand descriptors. Benchmark the chosen gameplay transport separately.

## Open

- Name → hash resolution and version history are not specified in Verse's public docs yet; the release log is Kadrum's record until they are.
- No JS SDK package is published; publishing shells out to the `verse` CLI.
