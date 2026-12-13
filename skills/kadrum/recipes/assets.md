# Preparing local textures

Keep owned originals, configuration and reports **outside** the game. Use a dedicated output folder. From the repository root:

```sh
kadrum assets examples/assets/config.json --output my-game/art --json > art-report.json
```

This example compares local `cwebp` and `avifenc` (libavif 1.x). Omit `compare` for PNG only, or list only tools present. The command never installs, uploads or downloads anything. Pin Node and encoder versions for repeatable bytes. It refuses to replace unrelated files in the output folder.

```json
{
  "compare": ["webp", "avif"],
  "maxMip": 2,
  "groups": [{ "id": "entry", "images": [
    { "id": "panel", "source": "panel.png", "kind": "color", "maxSize": 768, "quality": 84, "credit": "Kadrum", "rights": "Owned original" },
    { "id": "badge", "source": "badge.png", "kind": "color", "atlas": "ui", "credit": "Kadrum", "rights": "Owned original" }
  ] }]
}
```

- Use unique stable image ids. Give actual public `credit` and `rights` for **each** use. `source` is relative to the config folder: static 8-bit RGB/RGBA PNG, non-interlaced, no embedded ICC profile. Convert colour to sRGB first. Use straight alpha. Filenames, rights, input hashes, transforms and pixel rectangles ship in `assets.json`.
- `maxSize` limits the longer side (default 8192), never upscales or crops. `color` uses alpha-weighted linear-light resizing and extends edge colour under zero alpha. `normal` uses linear XYZ packed in RGB and renormalizes after resizing. `mask` never resizes. Read both data kinds without sRGB conversion or alpha premultiplication.
- Set `repeat: true` for a tile. Use hardware repeat on that whole image, not a subrectangle. `atlas` packs same-kind images in one group. Rectangles exclude the extruded `2^maxMip` border (default 4 px). Limit box-filtered mip sampling to `maxMip` (0–6), or disable mipmapping. Deeper mips and wide anisotropic taps can mix neighbours.
- PNG and optional exact lossless WebP compete by file size. Only standalone, opaque, non-repeating colour with explicit `quality` (1–99) also tries requested lossy WebP/AVIF. Review the chosen image on target browsers: quality scales differ. No KTX2/Basis: require a measured win in bytes **including the local decoder**, cold startup and runtime memory before considering it.

Use the output directly from an ES module; the rectangle origin is top left:

```js
const art = new URL('./art/', import.meta.url);
const { images } = await (await fetch(new URL('assets.json', art))).json();
const mark = images.find(image => image.id === 'bearing'); // repository example
const image = new Image();
image.src = new URL(mark.file, art).href;
await image.decode();
ctx.drawImage(image, mark.x, mark.y, mark.width, mark.height, 0, 0, mark.width, mark.height);
```

`--json` lists candidate sizes and group files relative to the output. Groups are charged in config order: `incrementalBytes` counts new textures, `duplicateBytes` counts reused payloads (one atlas is one payload). `bytes` adds the manifest once. Include `assets.json` with the first group that needs it. Put each hash-named texture in its earliest required offline group, then run `kadrum pwa my-game` and check the whole export.
