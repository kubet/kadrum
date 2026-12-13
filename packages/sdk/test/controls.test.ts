import { describe, expect, it, vi } from 'vitest';
import { controls } from '../src/controls.js';

// Only the browser owns event delivery and device state. Keep them local to each game.
function browser() {
  const navigator = { getGamepads: vi.fn<() => (Gamepad | null)[]>(() => []) };
  const win = Object.assign(new EventTarget(), { navigator, matchMedia: () => ({ matches: false }) });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win, hidden: false, hasFocus: () => false, activeElement: null,
    pointerLockElement: null as HTMLElement | null, exitPointerLock() { this.pointerLockElement = null; },
  });
  function element(width = 800, height = 400) {
    const captures = new Set<number>(), classes = new Set<string>();
    const node = Object.assign(new EventTarget(), {
      ownerDocument: doc, style: { touchAction: '', transform: '' }, offsetWidth: width,
      classList: {
        toggle: (cls: string, on: boolean) => on ? classes.add(cls) : classes.delete(cls),
        contains: (cls: string) => classes.has(cls), remove: (cls: string) => classes.delete(cls),
      },
      getBoundingClientRect: () => ({ width, height, left: 20, top: 10 }),
      focus: vi.fn(), hasAttribute: () => false, removeAttribute: vi.fn(),
      setPointerCapture: (id: number) => captures.add(id), hasPointerCapture: (id: number) => captures.has(id),
      releasePointerCapture: (id: number) => captures.delete(id),
    });
    return node as unknown as HTMLElement;
  }
  const surface = element();
  function pointer(target: EventTarget, type: string, id: number, x: number, y: number, extra: Partial<PointerEvent> = {}) {
    const e = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: id, clientX: x, clientY: y, pointerType: 'touch', button: 0,
    });
    Object.defineProperty(e, 'timeStamp', { value: extra.timeStamp ?? 0 });
    for (const [k, v] of Object.entries(extra)) if (k !== 'timeStamp') Object.defineProperty(e, k, { value: v });
    target.dispatchEvent(e);
  }
  function key(type: string, code: string, extra: Partial<KeyboardEvent> = {}) {
    const e = Object.assign(new Event(type, { cancelable: true }), { code }, extra);
    win.dispatchEvent(e);
    return e;
  }
  return { win, doc, navigator, surface, element, key, pointer };
}

const dt = 1 / 60;
const mouse = { pointerType: 'mouse' };

describe('frame input', () => {
  it('retains fast taps for one frame and does not lose a second binding on release', () => {
    const { surface, key } = browser();
    const input = controls({ surface, keys: { attack: ['KeyJ', 'Enter'] } });
    key('keydown', 'KeyJ');
    key('keyup', 'KeyJ');
    input.update(dt);
    expect(input.pressed('attack')).toBe(true);
    expect(input.released('attack')).toBe(true);
    expect(input.held('attack')).toBe(false);
    input.update(dt);
    expect(input.pressed('attack')).toBe(false);
    expect(input.released('attack')).toBe(false);
    key('keydown', 'KeyJ');
    input.update(dt);
    key('keydown', 'KeyJ', { repeat: true });
    key('keydown', 'Enter');
    key('keyup', 'KeyJ');
    input.update(dt);
    expect(input.held('attack')).toBe(true);
    expect(input.pressed('attack')).toBe(false);
    expect(input.released('attack')).toBe(false);
    key('keyup', 'Enter');
    expect(input.held('attack')).toBe(false);
    input.update(dt);
    expect(input.released('attack')).toBe(true);
  });

  it('combines look bindings with right-stick rates before scaling and inverting look', () => {
    const { surface, key, navigator } = browser();
    const input = controls({
      surface, keys: { lookRight: ['KeyL'], lookUp: ['KeyI'], lookDown: ['KeyK'] },
      turnRate: { x: 4, y: 3 }, settings: { sensitivity: .5, invertY: true },
    });
    key('keydown', 'KeyL');
    key('keydown', 'KeyI');
    input.update(.1);
    expect(input.device).toBe('keyboard');
    expect(input.turn).toEqual({ x: 1, y: -1 });
    expect(input.look.x).toBeCloseTo(.2);
    expect(input.look.y).toBeCloseTo(.15);
    const device = { connected: true, axes: [0, 0, .6, .8] };
    navigator.getGamepads.mockReturnValue([device as unknown as Gamepad]);
    input.update(.2);
    expect(input.device).toBe('pad');
    expect(input.turn.x).toBe(1);
    expect(input.turn.y).toBeCloseTo(-.2);
    expect(input.look.y).toBeCloseTo(.06);
    key('keydown', 'KeyK');
    device.axes = [0, 0, 0, 0];
    input.update(dt);
    expect(input.turn.y).toBe(0);
    expect(input.device).toBe('keyboard');
  });

  it('applies saved keyboard overrides, remaps held actions independently and caps diagonals', () => {
    const { surface, key } = browser();
    const input = controls({ surface, settings: { bindings: { forward: ['KeyZ', 'ArrowUp'] } } });
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
    key('keydown', 'KeyZ');
    key('keydown', 'ArrowRight');
    input.update(dt);
    expect(input.move.x).toBeCloseTo(Math.SQRT1_2);
    expect(input.move.y).toBeCloseTo(Math.SQRT1_2);
    input.remap('forward', ['KeyI', 'KeyW']);
    input.update(dt);
    expect(input.move).toEqual({ x: 1, y: 0 });
    key('keyup', 'KeyZ');
    key('keyup', 'ArrowRight');
    key('keydown', 'KeyI');
    key('keydown', 'KeyW');
    key('keyup', 'KeyI');
    input.update(dt);
    expect(input.move).toEqual({ x: 0, y: 1 });
    input.remap('forward', []);
    expect(input.held('forward')).toBe(false);
  });

  it('leaves native controls and browser shortcuts alone but still releases keys after focus changes', () => {
    const { surface, win, key } = browser();
    const onGesture = vi.fn();
    const input = controls({ surface, onGesture });
    expect(key('keydown', 'KeyW', { metaKey: true }).defaultPrevented).toBe(false);
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(true);
    Object.assign(win, { closest: (selector: string) => selector.includes('select') });
    key('keyup', 'ArrowDown');
    expect(key('keydown', 'ArrowRight').defaultPrevented).toBe(false);
    input.update(dt);
    expect(input.move).toEqual({ x: 0, y: 0 });
    expect(onGesture).toHaveBeenCalledExactlyOnceWith('back');
  });
});

describe('touch and drag', () => {
  it('steers, orbits and presses a button with two contacts without stealing or sticking', () => {
    const { surface, element, win, pointer } = browser();
    const stick = element(100, 100), nub = element(40, 40), attack = element();
    const input = controls({ surface, stick, nub, buttons: { attack } });
    pointer(stick, 'pointerdown', 1, 70, 30);
    pointer(surface, 'pointerdown', 2, 650, 200);
    pointer(attack, 'pointerdown', 3, 780, 300);
    pointer(attack, 'pointerdown', 4, 790, 310);
    pointer(win, 'pointermove', 2, 660, 180);
    pointer(win, 'pointerup', 3, 780, 300);
    input.update(dt);
    expect(input.touch).toBe(true);
    expect(input.move.y).toBeCloseTo(1);
    expect(input.look.x).toBeGreaterThan(0);
    expect(input.look.y).toBeLessThan(0);
    expect(input.pressed('attack')).toBe(true);
    expect(attack.classList.contains('pressed')).toBe(true);
    expect(nub.style.transform).toContain('-30px');
    pointer(win, 'pointercancel', 4, 790, 310);
    pointer(win, 'lostpointercapture', 1, 70, 30);
    pointer(win, 'pointerup', 2, 650, 200);
    input.update(dt);
    expect(input.held('attack')).toBe(false);
    expect(attack.classList.contains('pressed')).toBe(false);
    expect(input.move.y).toBe(0);
    expect(input.look.x).toBe(0);
    expect(input.tap).toBeNull();
  });

  it('lets only the initiating finger drag and finish a button alongside a free stick and look', () => {
    const { surface, element, win, pointer } = browser();
    const aim = element(), onDrag = vi.fn();
    const input = controls({ surface, buttons: { aim }, onDrag, radius: 50, touchSpan: 3 });
    pointer(surface, 'pointerdown', 1, 150, 300);
    pointer(aim, 'pointerdown', 2, 650, 200);
    pointer(aim, 'pointerdown', 3, 680, 230);
    pointer(surface, 'pointerdown', 4, 500, 300);
    pointer(win, 'pointermove', 1, 165, 280);
    pointer(win, 'pointermove', 2, 660, 170);
    pointer(win, 'pointermove', 3, 700, 230);
    pointer(win, 'pointermove', 4, 540, 300);
    pointer(win, 'pointerup', 2, 665, 175);
    input.update(dt);
    expect(input.device).toBe('touch');
    expect(input.stick).toEqual({ x: 150, y: 300, dx: .3, dy: -.4 });
    expect(input.look.x).toBeCloseTo(.3);
    expect(input.look.y).toBe(0);
    expect(onDrag.mock.calls).toEqual([['aim', 10, -30, 'touch'], ['aim', 5, 5, 'touch']]);
    expect(input.pressed('aim')).toBe(true);
    expect(input.released('aim')).toBe(true);
    expect(input.held('aim')).toBe(false);
    pointer(win, 'pointercancel', 3, 700, 230);
    pointer(win, 'pointerup', 1, 165, 280);
    input.update(dt);
    expect(input.cancelled('aim')).toBe(false);
    expect(input.stick).toBeNull();
  });

  it.each(['pointercancel', 'lostpointercapture'])('cancels a button without a final drag on %s', type => {
    const { surface, element, win, pointer } = browser();
    const aim = element(), onDrag = vi.fn();
    const input = controls({ surface, buttons: { aim }, onDrag });
    pointer(aim, 'pointerdown', 1, 100, 100);
    input.update(dt);
    pointer(win, type, 1, 0, 0);
    pointer(win, 'pointerup', 1, 0, 0);
    input.update(dt);
    expect(onDrag).not.toHaveBeenCalled();
    expect(input.cancelled('aim')).toBe(true);
    expect(input.released('aim')).toBe(false);
    expect(input.held('aim')).toBe(false);
    pointer(aim, 'pointerdown', 2, 100, 100);
    pointer(win, 'pointerup', 2, 100, 100);
    input.reset();
    expect(input.cancelled('aim')).toBe(false);
    input.update(dt);
    expect(input.pressed('aim')).toBe(false);
    expect(input.released('aim')).toBe(false);
  });

  it('respects surface offsets and accepts short, still world taps on either side only', () => {
    const { surface, win, pointer } = browser();
    const onGesture = vi.fn();
    const input = controls({ surface, onGesture });
    pointer(surface, 'pointerdown', 1, 410, 200);
    pointer(win, 'pointermove', 1, 455, 200);
    input.update(dt);
    expect(input.move.x).toBeGreaterThan(0);
    expect(input.look.x).toBe(0);
    pointer(win, 'pointerup', 1, 410, 200);
    expect(onGesture).toHaveBeenCalledExactlyOnceWith('pointer');
    pointer(surface, 'pointerdown', 2, 500, 300);
    pointer(win, 'pointerup', 2, 500, 300, { timeStamp: 500 });
    pointer(surface, 'pointerdown', 3, 500, 300);
    pointer(win, 'pointercancel', 3, 500, 300);
    input.update(dt);
    expect(input.tap).toBeNull();
    for (const x of [235, 600]) {
      pointer(surface, 'pointerdown', 4, x, 125);
      pointer(win, 'pointermove', 4, x, 126);
      pointer(win, 'pointerup', 4, x, 126, { timeStamp: 100 });
      input.update(dt);
      expect(input.tap).toEqual({ x, y: 126 });
      expect(input.look.y).toBe(0);
      input.update(dt);
      expect(input.tap).toBeNull();
    }
  });

  it('slides a floating base along with a long drag so a short reverse immediately slows movement', () => {
    const { surface, win, element, pointer } = browser();
    const stick = element(), nub = element();
    const input = controls({ surface, stick, nub, drag: 'move', radius: () => 40 });
    pointer(surface, 'pointerdown', 1, 500, 100, mouse);
    pointer(win, 'pointermove', 1, 700, 100, mouse);
    input.update(dt);
    expect(input.pressed('pointer')).toBe(true);
    expect(input.move.x).toBeCloseTo(1);
    expect(stick.hidden).toBe(false);
    expect(stick.style.transform).toContain('660px');
    pointer(win, 'pointermove', 1, 660, 100, mouse);
    input.update(dt);
    expect(input.move.x).toBe(0);
    pointer(win, 'pointerup', 1, 660, 100, mouse);
    expect(input.held('pointer')).toBe(false);
    expect(stick.hidden).toBe(true);
  });
});

describe('desktop', () => {
  it('claims a primary drag on down, including a fast release, and can leave the next drag for look', () => {
    const { surface, win, pointer } = browser();
    let aiming = true;
    const onDrag = vi.fn();
    const input = controls({ surface, mouse: { aim: [0] }, mouseScale: .01,
      mouseHold: button => button === 0 && aiming, onDrag });
    pointer(surface, 'pointerdown', 1, 400, 200, mouse);
    expect(input.held('aim')).toBe(true);
    aiming = false;
    pointer(win, 'pointermove', 1, 425, 190, mouse);
    pointer(win, 'pointerup', 1, 420, 190, mouse);
    input.update(dt);
    expect(input.device).toBe('mouse');
    expect(onDrag.mock.calls).toEqual([['aim', 25, -10, 'mouse'], ['aim', -5, 0, 'mouse']]);
    expect(input.look).toEqual({ x: 0, y: 0 });
    expect(input.pressed('aim')).toBe(true);
    expect(input.released('aim')).toBe(true);
    pointer(surface, 'pointerdown', 1, 400, 200, mouse);
    pointer(win, 'pointermove', 1, 425, 190, mouse);
    pointer(win, 'pointerup', 1, 425, 190, mouse);
    input.update(dt);
    expect(input.pressed('aim')).toBe(false);
    expect(input.look).toEqual({ x: .25, y: -.1 });
    expect(onDrag).toHaveBeenCalledTimes(2);
  });

  it('keeps a mouse action through lock acquisition, diverts relative motion and cancels on lock loss', () => {
    const { surface, win, doc, pointer } = browser();
    const onDrag = vi.fn();
    surface.requestPointerLock = vi.fn(async () => {});
    const input = controls({
      surface, mouse: { aim: [0] }, mouseHold: () => true, onDrag, mouseScale: .01,
      onGesture(action) { if (action === 'pointer') input.lock(); },
    });
    pointer(surface, 'pointerdown', 1, 400, 200, mouse);
    expect(surface.requestPointerLock).toHaveBeenCalledOnce();
    expect(surface.hasPointerCapture(1)).toBe(false);
    doc.pointerLockElement = surface;
    doc.dispatchEvent(new Event('pointerlockchange'));
    pointer(win, 'pointermove', 1, 400, 200, { ...mouse, movementX: 30, movementY: -10 });
    win.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 30, movementY: -10 }));
    input.update(dt);
    expect(input.held('aim')).toBe(true);
    expect(input.look).toEqual({ x: 0, y: 0 });
    expect(onDrag).toHaveBeenCalledExactlyOnceWith('aim', 30, -10, 'mouse');
    pointer(win, 'pointerup', 1, 400, 200, { ...mouse, movementX: 2, movementY: -3 });
    input.update(dt);
    expect(input.released('aim')).toBe(true);
    expect(onDrag).toHaveBeenLastCalledWith('aim', 2, -3, 'mouse');
    pointer(surface, 'pointerdown', 1, 400, 200, mouse);
    win.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 6, movementY: -9 }));
    input.update(dt);
    expect(input.look).toEqual({ x: 0, y: 0 });
    expect(onDrag).toHaveBeenLastCalledWith('aim', 6, -9, 'mouse');
    doc.pointerLockElement = null;
    doc.dispatchEvent(new Event('pointerlockchange'));
    pointer(win, 'pointerup', 1, 400, 200, mouse);
    input.update(dt);
    expect(input.cancelled('aim')).toBe(true);
    expect(input.released('aim')).toBe(false);
    expect(input.held('aim')).toBe(false);
    input.update(dt);
    expect(input.cancelled('aim')).toBe(false);
  });

  it('focuses an embed and requests lock inside the initiating gesture; locked actions fire on down', () => {
    const { surface, win, doc, pointer } = browser();
    surface.requestPointerLock = vi.fn(async () => {});
    const settings = { sensitivity: 1, invertY: false };
    const input = controls({ surface, settings, mouse: { attack: [0], dodge: [2] }, onGesture: () => input.lock() });
    pointer(surface, 'pointerdown', 1, 400, 200, mouse);
    expect(surface.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(surface.requestPointerLock).toHaveBeenCalledOnce();
    pointer(win, 'pointerup', 1, 400, 200, mouse);
    doc.pointerLockElement = surface;
    doc.dispatchEvent(new Event('pointerlockchange'));
    input.update(dt);
    expect(input.pressed('attack')).toBe(false);
    pointer(surface, 'pointerdown', 1, 400, 200, mouse);
    win.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 40, movementY: 20 }));
    input.update(dt);
    expect(input.pressed('attack')).toBe(true);
    expect(input.held('attack')).toBe(true);
    expect(input.look.x).toBeCloseTo(.1);
    expect(input.look.y).toBeCloseTo(.05);
    pointer(win, 'pointermove', 1, 400, 200, { ...mouse, button: 2, buttons: 3 });
    input.update(dt);
    expect(input.held('attack')).toBe(true);
    expect(input.pressed('dodge')).toBe(true);
    pointer(win, 'pointermove', 1, 400, 200, { ...mouse, button: 2, buttons: 1 });
    expect(input.held('dodge')).toBe(false);
    settings.sensitivity = 2;
    settings.invertY = true;
    win.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 40, movementY: 20 }));
    pointer(win, 'pointerup', 1, 400, 200, mouse);
    input.update(dt);
    expect(input.look.x).toBeCloseTo(.2);
    expect(input.look.y).toBeCloseTo(-.1);
    expect(input.held('attack')).toBe(false);
    input.unlock();
    expect(input.locked).toBe(false);
  });

  it('keeps click and drag distinct if pointer lock is denied', async () => {
    const { surface, win, pointer } = browser();
    surface.requestPointerLock = vi.fn().mockRejectedValue(new DOMException('Denied', 'SecurityError'));
    const input = controls({ surface, mouse: { attack: [0], dodge: [2] } });
    input.lock();
    pointer(surface, 'pointerdown', 1, 250, 150, mouse);
    pointer(win, 'pointermove', 1, 290, 170, mouse);
    pointer(win, 'pointerup', 1, 250, 150, mouse);
    input.update(dt);
    expect(input.look.x).toBeCloseTo(.1);
    expect(input.pressed('attack')).toBe(false);
    pointer(surface, 'pointerdown', 1, 250, 150, mouse);
    pointer(win, 'pointerup', 1, 251, 150, mouse);
    await Promise.resolve(); // The rejection settles after both pointer events.
    input.update(dt);
    expect(input.pressed('attack')).toBe(true);
    expect(input.released('attack')).toBe(true);
    pointer(surface, 'pointerdown', 1, 250, 150, { ...mouse, button: 2 });
    input.update(dt);
    expect(input.held('dodge')).toBe(true);
    pointer(win, 'pointerup', 1, 250, 150, { ...mouse, button: 2 });
    expect(input.held('dodge')).toBe(false);
  });
});

describe('devices and lifecycle', () => {
  it('filters stick drift, handles holes, uses frame time for orbit, and re-arms held buttons only after release', () => {
    const { surface, navigator, win } = browser();
    const device = { connected: true, axes: [.07, -.1, .07, .08], buttons: [{ pressed: true }] };
    navigator.getGamepads.mockReturnValue([null, device as unknown as Gamepad]);
    const input = controls({ surface, pad: { pause: [0, 9] } });
    input.update(dt);
    expect(input.move.x).toBe(0);
    expect(input.look.y).toBe(0);
    expect(input.pressed('pause')).toBe(true);
    input.reset();
    device.axes = [0, -1, 1, 0];
    input.update(.02);
    expect(input.move.y).toBeCloseTo(1);
    expect(input.look.x).toBeCloseTo(.054);
    expect(input.pressed('pause')).toBe(false);
    device.buttons[0]!.pressed = false;
    input.update(dt);
    expect(input.cancelled('pause')).toBe(false);
    device.buttons[0]!.pressed = true;
    input.update(dt);
    expect(input.pressed('pause')).toBe(true);
    win.dispatchEvent(new Event('blur'));
    input.update(dt);
    expect(input.move.y).toBe(0);
    win.dispatchEvent(new Event('focus'));
    input.update(dt);
    expect(input.pressed('pause')).toBe(false);
    device.buttons[0]!.pressed = false;
    input.update(dt);
    device.buttons[0]!.pressed = true;
    input.update(dt);
    expect(input.held('pause')).toBe(true);
    navigator.getGamepads.mockReturnValue([]);
    input.update(dt);
    expect(input.held('pause')).toBe(false);
    expect(input.cancelled('pause')).toBe(true);
    expect(input.released('pause')).toBe(false);
    expect(input.move.y).toBe(0);
  });

  it('keeps keyboard input usable when an embed forbids gamepads', () => {
    const { surface, key, navigator } = browser();
    navigator.getGamepads.mockImplementation(() => { throw new DOMException('Denied', 'SecurityError'); });
    const input = controls({ surface });
    key('keydown', 'KeyA');
    input.update(dt);
    input.update(dt);
    expect(input.move.x).toBe(-1);
    expect(navigator.getGamepads).toHaveBeenCalledOnce();
  });

  it('drops held and queued input, releases capture, and restores browser behavior after disposal', () => {
    const { surface, win, doc, element, pointer, key } = browser();
    const attack = element();
    surface.style.touchAction = 'pan-y';
    const input = controls({ surface, buttons: { attack } });
    for (const [target, type] of [[win, 'blur'], [doc, 'visibilitychange'], [win, 'pagehide']] as const) {
      key('keydown', 'KeyW');
      pointer(attack, 'pointerdown', 1, 10, 10);
      pointer(surface, 'pointerdown', 2, 600, 200);
      pointer(win, 'pointermove', 2, 630, 200);
      target.dispatchEvent(new Event(type));
      input.update(dt);
      expect(input.move.y).toBe(0);
      expect(input.look.x).toBe(0);
      expect(input.pressed('attack')).toBe(false);
      expect(attack.hasPointerCapture(1)).toBe(false);
      expect(input.held('pointer')).toBe(false);
    }
    input.dispose();
    expect(surface.style.touchAction).toBe('pan-y');
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(false);
    pointer(attack, 'pointerdown', 1, 10, 10);
    input.update(dt);
    expect(input.pressed('attack')).toBe(false);
  });
});
