# Movement and cameras

`kadrum new coast --template 3d` includes `mechanics.min.js` alongside the protocol. With a bundler use `@kadrum/sdk/mechanics`. All axes and poses are plain objects, not scene nodes. Use metres, seconds, +Y up, forward −Z; positive yaw turns right and positive pitch looks down.

```js
import { controls, character, thirdPerson, preferences, pauseState,
         adaptiveQuality, progress } from './mechanics.min.js';

// k is the game's SDK instance. Supply your canvas and ordinary HTML controls.
const prefs = preferences('coast');
const input = controls({ surface: canvas, stick, nub, buttons: { jump },
  settings: prefs.settings, keys: { jump: ['Space'], pause: ['KeyP'] },
  mouse: { jump: [0] }, pad: { jump: [0], pause: [9] },
  onGesture(action) { if (action === 'pointer' && !input.touch) input.lock(); } });
const body = character(), camera = thirdPerson({ raycast });
const rest = pauseState(k, paused => {
  input.reset();
  if (paused) { input.unlock(); k.gameplayStop(); } else k.gameplayStart();
});
const quality = adaptiveQuality(), slot = progress('coast', k);
function frame(dt, elapsedMs) {
  input.update(dt); // once per frame, even in menus
  if (input.pressed('pause')) rest.set('menu', !rest.has('menu'));
  if (rest.paused) return;
  body.step(dt, input.move, camera.yaw);
  if (input.pressed('jump')) jumpFromGround();
  body.y = resolveGroundAndWalls(body);
  camera.step(dt, body, input.look, { moving: input.move.y > 0 });
  draw(camera, quality.update(elapsedMs, prefs.settings.quality));
}
```

- Give the surface `touch-action:none`. Center `nub` inside `stick`. A right drag, captured mouse or right stick supplies **deltas**; don't multiply look by dt again. Lock needs a user gesture; drag remains available without permission. `pressed` lasts one frame; `held` continues. Bind a new key with `input.remap('jump', ['KeyJ'])` and persist it using `prefs.set({bindings:{...prefs.settings.bindings, jump:['KeyJ']}})`. The same live settings object carries `volume` (0–1), `sensitivity`, `invertY` and `quality` (`auto`, `high`, `low`).
- Your `raycast(from,to)` returns clear distance in metres or `Infinity`. Include floor, props and closed gates. Supply `lock` as a world point, `center` as a one-frame request or `indoor` for shorter framing. Use the starter's adapter for scene transforms. For first person, use `firstPerson({collide(next,previous){ /* slide next along walls and set next.y */ }})`; set `feet` to the spawn, then `step(dt,input.move,input.look)`. Set `bob:0` for a steady view.
- Changing seats or stance? Supply `frame.height`, `arm` and `shoulder` in metres; the orbit eases them but traces from the actual pivot. `pitch` is the centring target, `minPitch`/`maxPitch` the bounds. Pass signed `forward` to gate following on positive travel instead of `moving`, and `reducedMotion` to disable automatic follow. For hand contacts, moving supports and transfers, opt into [contacts](contacts.md).
- `slot.save({v:1,coins}, 'jetty')` records progress and checkpoint together; omit the second argument to keep the checkpoint. `slot.load()` returns `{value,checkpoint,stamp}` or null. Use `await slot.remote()` before continuing for the newer local/host snapshot; request optional `storage`. Never move a player already playing to a late save. Handle sound and round start separately. Call `rest.dispose()` and `input.dispose()` before replacing a game.

### Interaction prompts

Create `const select = interactionFocus({ raycast, retention: .2 })` once per player. Each frame, `const focus = select(chest, nearby)` returns an original candidate or `null`. Supply an iterable of `{ id, x, y, z, reach, priority?, enabled? }` plus your own label and action. Put the point on the accessible surface. A ray hit *before* that point blocks it. Highest priority wins, then shortest 3D distance; the previous id gets a small distance advantage to prevent flicker, never extra reach. Draw and consume from that same result. See [actions](actions.md) for holds, consumption and touch fans, and [progress](progress.md) for clocks and transactions.

### First-person interactions

For views with a held action, bind `keys: {left:['KeyA'], right:['KeyD'], forward:['KeyW'], back:['KeyS'], lookLeft:['ArrowLeft'], lookRight:['ArrowRight'], lookUp:['ArrowUp'], lookDown:['ArrowDown']}`. `input.turn` combines the arrows and right stick before sensitivity; use it instead of `look` to steer a cursor. `turnRate: {x:2,y:1.5}` is in radians per second, `mouseScale` in radians per pixel and `touchSpan` in radians across the short edge. `input.stick` gives the active base in client pixels and normalized `dx,dy` for drawing your own stick. `input.device` selects prompts (`keyboard`, `mouse`, `touch`, `pad`).

Bind a button, key, mouse button and pad button to the same action. Use `mouseHold: button => button === 0 && inReach()` to claim a drag on press even without lock. `onDrag(action,dx,dy,pointerType)` receives raw pixel deltas, including the final position. Accumulate them until `update`, then process `pressed`, drag and `released` in order. A quick tap can have both edges. Handle `cancelled` separately: abandon the hold rather than committing it. When calling `reset()` yourself, cancel any pending interaction too.

`firstPerson({ease:{start:.1,stop:.07}, groundFollow:15, pitchLimit:1.25, collide})` eases velocity in seconds and follows stair height at a rate of 15/s without smoothing collision. `place({x,y,z,yaw,pitch})` uses foot elevation. For a scripted hand-off, `align(pose,.32)` and call `step(dt)` while `aligning`; use a duration of zero for a cut. `stop()` interrupts the transition and removes momentum. Set `bob` on the returned rig to change the amplitude in metres. `settings.reducedMotion` defaults to the system preference.

To keep earlier saves, `preferences(id, get => ({volume: get('silent') === 'true' ? 0 : 1}))` reads game-relative keys only without stored preferences. The fourth argument to `progress` can convert a pre-snapshot JSON value (return `undefined` if invalid). Call `slot.remote((local, hosted) => combine(local, hosted))` for cumulative records: both copies contribute regardless of timestamp, and the newer checkpoint wins. Start that read before saving; local play need not wait for it.
