# Publish

1. Build. `kadrum report <export> --run > RELEASE.md`. Unresolved errors block release.
2. Choose targets and check each: `kadrum check <export> --profile kadrum,poki,crazygames,gamesnacks`. A build that needs network can't target `gamesnacks`; say so instead of stripping features.
3. Ship:
   - Kadrum directory: `kadrum-directory add <export> --creator <name>` (each new digest becomes a release).
   - Verse: `kadrum publish <export> --verse <app-name>` (needs `verse init app <app-name>` once). Records address + digest in `.kadrum/releases.jsonl`.
   - Anywhere else: upload the export folder as-is.
4. Hand back: RELEASE.md, digest, URLs/addresses, and any profile that fails.
