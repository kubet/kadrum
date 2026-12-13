# Clock, pause and progress

Use one clock for the simulation. Its units are yours; here they are minutes. `sample` is live. Capture `freeze()` for a view that must keep its entry time while the simulation continues.

```ts
import { clock, pauseState, preferences, progress } from '@kadrum/sdk/mechanics';

const t = clock([{ id: 'open', duration: 2 }, { id: 'bell', duration: 0 },
  { id: 'closed', duration: 4 }], [{ id: 'approach', at: 5 }]);
t.advance(2, e => console.log(e.kind, e.id, e.cycle, e.at)); // exit, mark, enter
const fixed = t.freeze(); // closed, cycle 0, time 2, phase 0
t.restore(fixed.cycle * t.period + fixed.time);
```

A zero duration emits a mark, never an active interval. Advancing or restoring with a callback reports every edge in `(old, new]`, including every wrap. `at` is absolute; `time` is within the cycle. Seeking backward undoes those edges in reverse order. Restore without a callback to reconstruct the current phase without replaying effects. Don't grant rewards from skipped events.

## One writer per slot

Use plain JSON and request optional `storage`. Keep the older fourth-argument conversion function for pre-snapshot values, or set `migrate` in these options. Here `k` is your SDK instance.

```ts
type State = { v: 2; tickets: number };
let started = false;
const slot = progress<State>('station', k, 'trip', {
  version: 2, adopt: () => !started,
  validate(value, checkpoint) {
    const s = value as { v: number; tickets: number } | null;
    return !!s && (s.v === 1 || s.v === 2) && Number.isSafeInteger(s.tickets)
      && s.tickets >= 0 && (checkpoint === undefined || typeof checkpoint === 'string');
  },
  migrations: { 1: old => ({ ...(old as object), v: 2 }) },
});
let state: State = slot.load()?.value ?? { v: 2, tickets: 0 };
slot.remote().then(s => { if (!started && s) state = s.value; });

function stamp(trip: number) {
  started = true; // set at first play, even if there's nothing to save yet
  const next = slot.grant(`ticket:${trip}`, state, draft => {
    if (draft.tickets >= 10) return false;
    draft.tickets++;
    return true;
  }, 'platform');
  if (next) state = next; // show feedback only now
}
```

- Check every version and checkpoint. Each migration must increase `value.v` by one. Invalid or future records are left intact: `slot.incompatible` is `'local'` (continue in memory) or `'remote'` (block host writes). `adopt` runs when the host answers, **before** a merge or local write. Never wait for attachment to enable play.
- `grant` commits a synchronous draft, durable id and checkpoint in one snapshot. Refusal or duplicate returns `undefined`. `slot.save(state)` preserves receipts and checkpoint; pass a second argument to replace the checkpoint. Local updates are immediate; host writes are queued. Check `slot.persistent` for local storage failure. Use `{ persistent: false }` to skip **both** local and host storage.
- Keep settings out of progress. `preferences('station', undefined, { persistent: false })` is temporary; omit the options to persist. `prefs.set({ hand: 'left' })` sets the action side. Host mute should silence output, not change saved volume. With `const rest = pauseState(k, resetInput)`, change only `rest.set('menu', open)`; gate simulation on `rest.paused` so neither host resume nor tab visibility clears the other reasons. Dispose on teardown.

After building, serve the repository root and open `examples/progress.html` to try skips, reloads, a one-time stamp and a memory-only preview.
