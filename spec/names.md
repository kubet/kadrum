# Signed names

The part of Verse's model Kadrum needs, without Verse: a key owns a name, and every release is a signed record binding that name to a build digest. No accounts; ownership is the key.

## Identity

An Ed25519 key pair. The public key, base64url without padding (43 characters), is the owner. `kadrum publish` creates the private key at `~/.kadrum/key.pem` (mode 0600) on first use. Losing it loses the names; anyone holding it can publish as you.

A game's address is `@<key>/<id>`, where `id` is the manifest id.

## Release record

```json
{"kadrum":1,"type":"release","key":"<43 chars>","name":"<manifest id>","seq":1797110400000,"digest":"sha256:<64 hex>","version":"1.2.0"}
```

- `seq`: strictly increasing per name (the publisher's clock in ms). A directory refuses a `seq` not greater than the last one it accepted: no replay, no rollback.
- `digest`: the build digest (`kadrum digest`) of the exact files uploaded.
- Signed bytes: the UTF-8 JSON above with fields in exactly this order and no whitespace. Signature: Ed25519, base64url.

A signed release is `{"release": <record>, "sig": "<base64url>"}`.

## Directory API

| Request | Result |
|---|---|
| `POST /api/releases`, body: export as tar.gz, header `x-kadrum-release: base64url(JSON signed release)` | 201 with the creation. 401 unsigned or bad signature; 400 when the signed name, version or digest does not match the files, or `kadrum check` fails; 403 when another key owns the name; 409 for an old `seq` or a concurrent update. With an admin token configured, `Authorization: Bearer <token>` is also required. |
| `GET /api/names/@<key>/<id>` | `{address, releases: [signed release, ...]}`: every record verifies on its own. |
| `GET /@<key>/<id>` | Redirect to the game page. |

The first signed release claims a free name. Entries an admin added without a key cannot be claimed by one.

## Relation to Verse

Same shape: content by hash, a signed name pointing at it, redeploys update the name. `kadrum publish --verse` still deploys through the `verse` CLI when it is installed; the signed record above is what a Kadrum directory verifies.
