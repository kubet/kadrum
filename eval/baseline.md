# Baseline: pilot games before any agent

`kadrum check <export> --profile web --run` on each unmodified export, 2026-12-12. This is the starting point agents work from, and the checker's own validation against real projects.

| Game | Result | Findings |
|---|---|---|
| 2048 | PASS | No manifest, no SDK (expected) |
| Hextris | PASS, 5 warnings | `http://` Google Fonts stylesheet (mixed content on HTTPS); `https://hextris.io/a.js` fails with a certificate error; `unload` blocked by permissions policy |
| Clumsy Bird | PASS | No manifest, no SDK |
| LittleJS Breakout | FAIL | Engine imported from `../../dist/littlejs.esm.js` and favicon from `../favicon.png`, both outside the export folder |
| Racing Game | FAIL | Vite `base: '/'`: 60+ root-absolute URLs that 404 under a sub-path; CSS `url(./textures/no_sound.png)` resolves to a missing `assets/textures/` file; 12.4 MB total, over Poki's 8 MB guidance |
| Dodge the Creeps | not run | Needs Godot 4.3+ with web export templates |

Checker fixes this baseline drove: unquoted HTML attributes, ES module/worker specifiers, bare specifiers (static imports only; guarded dynamic `import('module')` in engine glue is not an error), mixed-content `http://`, sub-path serving in `--run`, external request failures with URLs, and de-duplicated 404 reporting.
