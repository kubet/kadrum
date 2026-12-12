# Adopt an existing game

1. `kadrum inspect <project>`. Note `build`, `exports`, `static`.
2. Build once with the project's own command. Run `kadrum check <export> --profile web` to record the baseline. Errors here predate you; list them, don't hide them.
3. `kadrum init <static-dir> --name "<title>"`, so the build copies `kadrum.json` into the export. With no build step, use the export folder itself. Set `input`, `presentation`, and `capabilities` from what the game actually uses.
4. Add the SDK where the game boots:
   ```js
   import { kadrum } from '@kadrum/sdk';           // or './kadrum.min.js' without a bundler
   const k = kadrum({ id: '<manifest id>', optional: [] });
   // once the first screen accepts input:
   k.ready();
   // when active play begins/ends (not menus):
   k.gameplayStart(); k.gameplayStop();
   k.on('pause', ...); k.on('resume', ...); k.on('mute', ...); k.on('unmute', ...);
   ```
   Hook into existing pause/mute code. Do not add a loading gate. Where to hook, in order of preference:
   - The engine's own state API (melonJS `me.state.change`, a store subscription, a scene's `create()`).
   - Methods looked up at call time (`Proto.prototype.emit`, called as `this.emit(...)`). Not methods the game binds in a constructor (`this.move.bind(this)`): wrapping those after construction does nothing.
   - A global state variable written from many places: compare it once per frame from your integration file.
   Keep the integration in one new file where possible, plus one `<script type="module">` line.
5. Rebuild. `kadrum check <export> --run --play`. Fix until PASS with ready in both hosts and a gameplay-start (see diagnose.md). If the probe can't start play, confirm by hand once.
6. Confirm the diff touches no build config or dependency other than adding `@kadrum/sdk`.

Report: files changed, check result, hello/ready timings, anything unresolved.
