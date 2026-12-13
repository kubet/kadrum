# Focus, holds and touch targets

Use `@kadrum/sdk/mechanics` for input and focus. Add `@kadrum/sdk/touch` only for layout or radial selection. Without a bundler, copy `mechanics.min.js` and `touch.min.js` beside the game. See `examples/touch-game` for a working three-contact camera.

```ts
import { controls, interactionFocus, preferences, type Interaction } from '@kadrum/sdk/mechanics';
import { radialHold, touchLayout } from '@kadrum/sdk/touch';

const prefs = preferences('survey');
const { settings } = prefs;
const pick = interactionFocus({ raycast });
const wheel = radialHold({ count: 5, delay: .24, radius: 30, hysteresis: 8 });
let x = 0, y = 0;
const input = controls({ surface, stick, nub, buttons: { use, tools }, settings,
  keys: { use: ['KeyE'], tools: ['KeyF'] }, pad: { use: [2], tools: [3] },
  onDrag(action, dx, dy) { if (action === 'tools') { x += dx; y += dy; } },
});

type Offer = Interaction & { label: string; seconds?: number; use(): void };
function step(dt: number, offers: Iterable<Offer>) {
  input.update(dt); // once per displayed frame, before any fixed simulation steps
  const offer = pick(chest, offers);
  const phase = pick.hold(input, 'use', dt, offer?.seconds);
  if (phase === 'complete') offer!.use();
  drawPrompt(offer?.label, input.hint('use'), pick.progress);

  const released = input.consume('tools', 'released');
  if (input.consume('tools', 'cancelled')) wheel.cancel();
  else if (input.held('tools') || released) {
    wheel.step(dt, x, y); // include the final pointer position before releasing
    if (released) {
      const slot = wheel.release();
      if (slot !== null) choose(slot);
    }
  }
  if (!input.held('tools')) x = y = 0;
}
```

Call `hold` even when focus is null. A positive duration pins the **id**, not the object; lost reach, occlusion, disabling, changing action, interruption or early release returns `cancelled`. Zero seconds accepts an immediate tap. Completion fires once. Call `pick.cancel()`, `wheel.cancel()` and `input.reset()` and clear accumulated drag when pausing. Use `input.consume(action)` instead of `pressed` to give the first handler ownership. It removes only that press; `released` and `cancelled` can be claimed separately. Use one action name for mutually exclusive handlers. `hint` uses the current device and live remaps; give touch buttons short accessible names. Keep native button activation as an alternative to holding.

```ts
// Read CSS env(safe-area-inset-*) from a padded viewport element on resize.
const layout = touchLayout(width, height, ['use', 'tools'], {
  insets, hand: settings.hand, reducedMotion: settings.reducedMotion,
  slots: ['tools', 'use'], size: 56, gap: 8, stick: 112,
});
```

Position `stick` and each target at its `x,y` centre with `size` in CSS pixels. Append real buttons in `targets` order (natural Tab order); `slots` changes physical placement only. Minimum size is 48, gap 8; impossible fits throw `RangeError` rather than overlapping. Use `layout.duration` seconds for optional transitions, zero for reduced motion. `prefs.set({ hand: 'left' })` moves actions left and steering right on the next contact; reset and lay out again. `input.remap('use', ['KeyU'])` changes keyboard hints immediately. Persist via `prefs.set({ bindings: { ...settings.bindings, use: ['KeyU'] } })`.

Wheel indices start at up and increase clockwise. Draw while `wheel.open`; `index` is null in the centre and `dwell` counts seconds in one sector. Use `radius: .45` for normalized stick coordinates instead of pixels. `latch()` opens immediately for tap or keyboard access; step while latched, then call `release()` on confirmation or `cancel()` to dismiss. Keep the prior choice on a null result.
