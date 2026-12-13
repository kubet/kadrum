# Manifest: `kadrum.json`

Lives at the root of the export. JSON Schema: [manifest.schema.json](manifest.schema.json). Validator: `kadrum check`.

```json
{
  "kadrum": 1,
  "id": "studio.space-race",
  "name": "Space Race",
  "version": "2.3.0",
  "entry": "index.html",
  "description": "Race rival pilots through asteroid fields, alone or with friends.",
  "categories": ["racing", "action"],
  "screenshots": ["screenshots/1.png", "screenshots/2.png", "screenshots/3.png"],
  "presentation": { "orientation": "landscape", "aspectRatio": "16:9", "resizable": true },
  "input": ["keyboard", "gamepad"],
  "capabilities": { "required": ["sessions"], "optional": ["storage"] },
  "multiplayer": { "compat": "7" },
  "source": { "url": "https://github.com/studio/space-race", "license": "MIT" },
  "remix": { "of": "studio.space-race-classic", "allowed": true }
}
```

| Field | Required | Rule |
|---|---|---|
| `kadrum` | yes | Protocol version. Integer. Currently `1`. |
| `id` | yes | 1–64 chars, `a-z 0-9 . -`, alphanumeric at both ends. Stable across releases. |
| `name` | yes | ≤ 80 chars. |
| `version` | yes | Creator's release label, ≤ 64 chars. Free-form; the build digest is the exact identity. |
| `entry` | yes | Relative path to an `.html` file inside the export. No leading `/`, no `..`, no scheme. |
| `description` | no | One sentence for listings, ≤ 160 chars, no line breaks. |
| `categories` | no | 1–3 different values from the list below. Directories group and list games by them. |
| `screenshots` | no | Up to 6 relative paths to `.png`, `.jpg`, `.jpeg` or `.webp` files inside the export, no `..`. The first is the cover. 16:9 recommended (1280×720); `kadrum shots` saves up to three distinct frames by default. |
| `offline` | no | Staged installation and byte limits, described below. Omit for a complete precache. |
| `presentation.orientation` | no | `landscape`, `portrait`, `any`. |
| `presentation.aspectRatio` | no | `"W:H"`. |
| `presentation.resizable` | no | Whether the game handles arbitrary sizes. |
| `input` | no | Any of `keyboard`, `mouse`, `touch`, `gamepad`. |
| `capabilities.required` | no | Capabilities the game cannot run without. |
| `capabilities.optional` | no | Used when granted. Must not overlap `required`. |
| `multiplayer.compat` | if `multiplayer` | Game-specific network compatibility version. |
| `source.url` | no | http(s) URL of the source. |
| `source.license` | no | SPDX identifier recommended. |
| `remix.of` | no | `id` or URL of the creation this derives from. |
| `remix.allowed` | no | Whether others may remix this one. |

Categories: `action`, `arcade`, `puzzle`, `racing`, `sports`, `shooter`, `platformer`, `strategy`, `simulation`, `adventure`, `rpg`, `card`, `word`, `music`, `casual`.

`kadrum check` also opens each screenshot: a listed file missing from the export is `screenshot.missing`, content that does not match its extension is `screenshot.format` (both errors), and a PNG whose size is not 16:9 is `screenshot.aspect` (warning). See [checks.md](checks.md).

`"offline": {"entry":["game.js"],"deferred":{"music":["audio/"],"courses":["tracks/"]},"initialBytes":3000000,"totalBytes":12000000}`. All fields are optional. Paths are relative to the export, within the entry folder; a trailing slash selects the subtree. Each selector must match, and groups must not overlap. Group names follow `id` rules; `entry` is reserved. The entry HTML and all unassigned installable files are eager. Listed screenshots are not installed. Use integer bytes: **strictly below** `initialBytes` for distinct startup files (including worker and entry install), **at most** `totalBytes` for the whole export including screenshots. Run `pwa` and then `check --profile kadrum,pwa --run --play`; runtime checks cover paths computed by the game.

Unknown top-level fields produce a warning. Prefix extensions with `x-`.

Error codes: `manifest.parse`, `manifest.type`, `manifest.field.missing`, `manifest.field.type`, `manifest.field.value`, `manifest.protocol-unsupported`. Warning: `manifest.field.unknown`.
