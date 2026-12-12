# Glide

A low-poly 3D canyon flyer in raw WebGL2: steer a paper glider through an endless canyon, fly through rings, miss the rock. Plain ES modules, no libraries, no build step; this folder is the export, installable and playable offline.

Play: `node packages/cli/dist/bin.js serve examples/3d-game` from the repo root, open the printed URL, tap or press Space. Steer by dragging, or with arrows / WASD.

After editing: `kadrum pwa examples/3d-game` (refreshes the offline precache), then `kadrum check examples/3d-game --profile kadrum,pwa --run --play`.
