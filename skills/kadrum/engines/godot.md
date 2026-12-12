# Godot 4 web export

- Godot 4.3+: disable **Thread Support** in the Web export preset unless you need threads. With threads the game needs cross-origin isolation (COOP/COEP headers) on the host page too, which most portals and iframes do not provide.
- Add the SDK with the preset's **HTML > Head Include**:
  `<script type="module">import { kadrum } from './kadrum.min.js'; window.kadrum = kadrum({ id: '…' });</script>`
- Call it from GDScript: `JavaScriptBridge.eval("window.kadrum && window.kadrum.ready()")`.
- Godot does not copy arbitrary files into the export. Copy `kadrum.json` and `kadrum.min.js` next to the exported `.html` in the same script that runs the export.
- Export folder: wherever the preset writes. `entry` is the exported `.html` name.
