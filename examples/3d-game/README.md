# Glide

A low-poly 3D canyon flyer in raw WebGL2: steer a paper glider through an endless canyon, fly through rings, miss the rock. Plain ES modules with local Kadrum controls, camera and adaptive quality. No build step; this folder is the export, installable and playable offline.

Play: `node packages/cli/dist/bin.js serve examples/3d-game` from the repo root, open the printed URL, then tap or press Space / A. Steer by dragging, with arrows / WASD or the left stick. Pause with P / Start, mute with M / Y. Tap the quality button in the menu or press Q to cycle between automatic, low and high.

After takeoff, pause and select **Motion lab** to scrub through a canyon climb or moving transit transfer. These files are a deferred group: the first play starts their idle download, and approaching the link requests them immediately. Once it reads **Saved offline**, try the link without a network connection.

After editing: `kadrum pwa examples/3d-game` (refreshes the offline precache), then `kadrum check examples/3d-game --profile kadrum,pwa --run --play`.
