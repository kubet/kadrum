# Unity WebGL

- Export folder: the WebGL build output (`index.html`, `Build/`, `TemplateData/`).
- `server.precompressed`: Player Settings > Publishing Settings. Either enable **Decompression Fallback** or set **Compression Format** to **Disabled**. Brotli without the right `Content-Encoding` header fails on most hosts.
- Put `kadrum.json` and `kadrum.min.js` in a WebGL template folder (`Assets/WebGLTemplates/<name>/`); Unity copies its files into every build. Select the template in Player Settings.
- In the template's `index.html`: `<script type="module">import { kadrum } from './kadrum.min.js'; window.kadrum = kadrum({ id: '…' });</script>`
- Call from C# through a `.jslib` in `Assets/Plugins/WebGL/`:
  ```js
  mergeInto(LibraryManager.library, {
    KadrumReady: function () { window.kadrum && window.kadrum.ready(); },
    KadrumGameplayStart: function () { window.kadrum && window.kadrum.gameplayStart(); },
    KadrumGameplayStop: function () { window.kadrum && window.kadrum.gameplayStop(); },
  });
  ```
  ```csharp
  [DllImport("__Internal")] static extern void KadrumReady();
  ```
