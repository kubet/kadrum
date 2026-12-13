# Ledges, moving seats and riding

Import `traversal`, `seatTransfer` and `mountedMotion` from `./contacts.min.js` (bundler: `@kadrum/sdk/contacts`). See `examples/3d-game/motion.html`: choose Canyon or Transit, play, scrub, step between phases or check Interrupt for a blocked crest and interrupted transfers. No extra entry scripts are needed to play the flyer.

Use seconds, metres and radians, +Y up, forward −Z, positive yaw right. A pose is `{x,y,z,yaw}`. Step once per simulation slice (≤1/60 s); pass actions as **edges**, not holds. Each rig reuses its frame: consume `transition` and `reason` now, copy a pose if keeping it. `phase` is normalized; `transition` names the newly entered state or is `null`. Your game still owns free motion, reach, animation and camera control.

```js
import { traversal, mountedMotion, seatTransfer } from './contacts.min.js';

const climb = traversal({ lip, support, grip, crest, fits, surface, offset: .35 });
const drive = mountedMotion({ surface, clearance, margin: 1.2, height: 1.9, follow: 12 });
const change = seatTransfer({ seat, release, canMount, origin });

// Pass the resolved body pose back on the next step.
const frame = climb.step(dt, body, { action, travel });
Object.assign(body, frame.pose);
```

- `lip(body, 0, null)` returns `{id,x,y,z,nx,nz}` (outward horizontal normal) or `null`. While hanging, `lip(at, metres, held)` queries a signed distance along that edge, positive right. Probe .18 m ahead by default. `support(held)` refreshes a moving point with the same id; return `null` on loss. Omit for fixed edges. `grip(point, lip, side)` checks each palm, −1 left, +1 right; without it the lip must guarantee both. Use `contacts.left/right` as hand targets.
- `fits(pose, height)` checks the full body. `crest(lip)` returns a safe landing pose or `null`, checked throughout the lift. `step`, `mantle` and `pull` lift **before** crossing. A late obstruction reverses the lift (`reversing`); a failed pull stays hanging. `catch` settles into `hang`, `travel` is signed m/s, `drop` suppresses another catch on that id for `dropDelay` (.32 s). `crawl` folds; pass negative travel to reverse. `stand` requires headroom. `surface(pose)` returns `{y,normal?}` with an optional unit `{x,y,z}` normal, or `null`.
- `change.step(dt, body, 'mount' | 'dismount' | 'abort')` follows `seat()` in world space. Omit the action while continuing. Optional `origin()` follows a moving departure; `canMount(body, seat)` can refuse or interrupt boarding. `release(side)` returns a safe exit or `null`. Both sides blocked means stay seated; a newly blocked exit reverses to the seat. Only switch motion ownership when `mounted` changes. Use `contacts.side`, `contacts.weight` and `contacts.seat`; abort winds the same phase backwards.
- `drive.step(dt, base, {speed, turn, reducedMotion})` takes desired forward m/s and rad/s. Sweep `clearance(from, to, stop)` through the turn and the stopping distance beyond `to` (braking distance plus `margin`). Set `minUp` for slopes. Apply `pose` to the base, update the seat transform, then step the transfer. `contacts.distance` is actual travel and `phase` cycles by `stride`. `camera` is a separate damped world pivot. Reduced motion removes optional `bob`, never contact time.
