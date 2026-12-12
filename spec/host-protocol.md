# Host protocol 1

A game talks to its host with JSON-cloneable messages. In browsers the transport is `postMessage` between the game frame and its parent; any transport that preserves order works.

Every message has `kadrum` (protocol version) and `type`.

## Startup rules

1. **Standalone resolves immediately.** A top-level game has no host; the SDK reports that synchronously and starts nothing on the network.
2. **Gameplay never waits for a host.** A framed game sends `hello` at once and keeps running. If no `welcome` arrives within the attach timeout (SDK default 1000 ms), it proceeds standalone. A late `welcome` still attaches.
3. **Hosts answer `hello` without network round trips.** `granted` is based on configured providers, not loaded ones; providers may load on first call.
4. **Required means explicit.** A call to an absent capability fails with a coded error (`no_host`, `capability_unavailable`), never a hang.

## Game → host

| type | Fields | Meaning |
|---|---|---|
| `hello` | `sdk`, `session?`, `id?`, `required[]`, `optional[]` | First message. Starts or restarts the session. `session` is a random string per game document. |
| `ready` | | The game accepts input. |
| `gameplay-start` | | Active play began (not menus or loading). |
| `gameplay-stop` | | Active play paused or ended. |
| `complete` | `data?` | A declared completion (level, run, story). |
| `event` | `name`, `data?` | Game-declared event. |
| `error` | `error: {code, message, capabilities?}` | Reportable failure. `capability_missing` lists required capabilities not granted. |
| `call` | `session?`, `id`, `capability`, `method`, `args[]` | Capability request. `id` is unique per session. |

## Host → game

When the `hello` carried a `session`, every host message carries the same `session`.

| type | Fields | Meaning |
|---|---|---|
| `welcome` | `host: {name, version}`, `granted[]`, `controls[]` | Reply to a supported `hello`. |
| `reject` | `reason`, `supported[]` | Reply to an unsupported protocol version. |
| `result` | `id`, `ok: true`, `value?` | Call succeeded. |
| `result` | `id`, `ok: false`, `error: {code, message}` | Call failed: `capability_unavailable`, `method_unknown`, `provider_error`. |
| `control` | `action` | One of the `controls` announced in `welcome`: `pause`, `resume`, `mute`, `unmute`. |

## Host obligations

- Ignore every message before a valid `hello`.
- `granted` = (`required` ∪ `optional`) ∩ provided, without duplicates.
- Send only controls announced in `welcome`.
- Answer every `call` of the current session with exactly one `result`. A new `hello` ends the previous session: results of its pending calls are dropped, never sent.
- After the handshake, ignore messages with another `kadrum` version, or another `session` than the current one.
- Treat capability names as plain strings: `constructor` or `toString` is granted only if a provider is configured under that exact name.
- Accept messages only from the game's frame and origin; post only to that origin.
- Serve games from a different origin than the host page when the frame has `allow-scripts allow-same-origin`.

## Game obligations

- Send `hello` before anything else, with a fresh `session` per document.
- Ignore host messages with another `session`, and (except `reject`) another `kadrum` version. Ignore a malformed `welcome`.
- Post to the parent only; accept messages only from the parent window.
- Handle every optional capability being absent.

## Example

```
game  {kadrum:1, type:"hello", sdk:"@kadrum/sdk 0.1.0", session:"k3x9", id:"kadrum.example.dodge", required:[], optional:["storage"]}
host  {kadrum:1, type:"welcome", session:"k3x9", host:{name:"@kadrum/host", version:"0.1.0"}, granted:["storage"], controls:["pause","resume","mute","unmute"]}
game  {kadrum:1, type:"ready"}
game  {kadrum:1, type:"call", session:"k3x9", id:1, capability:"storage", method:"get", args:["best"]}
host  {kadrum:1, type:"result", session:"k3x9", id:1, ok:true, value:"12"}
game  {kadrum:1, type:"gameplay-start"}
host  {kadrum:1, type:"control", action:"pause"}
```
