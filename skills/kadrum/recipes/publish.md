# Publish

1. Build, `kadrum pwa <export>`, then `kadrum check <export> --profile kadrum,pwa --run --play` until PASS.
2. Choose targets and check each: `kadrum check <export> --profile kadrum,pwa,poki,crazygames,gamesnacks`. A game that needs network can't target `gamesnacks`; say so instead of stripping features.
3. Ship:
   - Kadrum directory: `kadrum publish <export> --directory <url> --creator "<the person's name>"`. The creator is the person or team publishing, shown as "By …" on the game page: ask the user for it. Never put your own name, the agent's name or a model name there. Signs the release with `~/.kadrum/key.pem` (created on first publish; tell the user to back it up). Prints the address `@<key>/<id>`; the key owns that name from then on.
   - Verse: `kadrum publish <export> --verse <app-name>` (needs `verse init app <app-name>` once).
   - Any static host: upload the export folder as is. It installs and plays offline from any sub-path.
4. Hand back: the address or URL, the digest, and any profile that fails.
