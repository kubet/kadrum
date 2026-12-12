# Conformance

Fixtures any implementation can run. `pnpm test` runs them against `@kadrum/host`, `independent-host/`, and the CLI validator.

## manifests/

`valid/*.json` must validate with no errors. `invalid/*.json` must fail with at least the `{code, path}` pairs in `expected.json`.

## protocol/

Host-side transcripts. A runner connects the host under test to a scripted game and walks `steps` in order:

| Step | Meaning |
|---|---|
| `{ "game": msg }` | Deliver `msg` to the host as if the game sent it. |
| `{ "host": msg }` | The host's next message must contain every field in `msg` (extra fields allowed, nested objects compared the same way). |
| `{ "control": action }` | Ask the host to send a control. |
| `{ "none": true }` | The host sends nothing in response to the previous step. |

`host.providers` describes the providers to configure: each method is `{ "returns": value }` or `{ "throws": message }`.

## independent-host/

A second host written only from `spec/host-protocol.md`. The demo (`pnpm demo`) runs the unchanged example game in it, in `@kadrum/host`, and top-level.
