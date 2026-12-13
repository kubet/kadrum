type Bindings<T> = Record<string, readonly T[]>;
type Point = { x: number; y: number };

export interface ControlOptions {
  surface: HTMLElement;
  /** Fixed pad with a centered nub. Without one, left-side touches still steer. */
  stick?: HTMLElement;
  nub?: HTMLElement;
  /** 'move' uses the whole surface as a floating stick, including mouse drags.
   * Position its optional indicator fixed at 0,0 with pointer-events:none. */
  drag?: 'move' | 'look';
  /** Stick travel in CSS pixels. Defaults to the pad's available travel or 60. */
  radius?: number | (() => number);
  buttons?: Record<string, HTMLElement>;
  /** KeyboardEvent.code lists. Override left/right/forward/back to replace WASD + arrows.
   * Bind lookLeft/lookRight/lookUp/lookDown for directional look. */
  keys?: Bindings<string>;
  mouse?: Bindings<number>;
  /** Claim a bound mouse button on down for an action drag instead of looking or clicking. */
  mouseHold?: (button: number) => boolean;
  /** Raw CSS pixel deltas from an action button's first pointer or a held mouse binding. */
  onDrag?: (action: string, dx: number, dy: number, pointerType: string) => void;
  /** Keyboard and right-stick radians per second, before sensitivity. */
  turnRate?: Point;
  /** Mouse radians per pixel and touch radians per short side of the surface. */
  mouseScale?: number;
  touchSpan?: number;
  pad?: Bindings<number>;
  /** Hand for actions. The opposite half of the touch surface steers. */
  settings?: { sensitivity?: number; invertY?: boolean; bindings?: Bindings<string>; hand?: 'left' | 'right' };
  /** Synchronous activation hook for audio and lock(). Touch activates on release. */
  onGesture?: (action: string) => void;
}

const PRESS = 1, RELEASE = 2, CANCEL = 4;
const edges = { pressed: PRESS, released: RELEASE, cancelled: CANCEL };

const directions = {
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'],
};

function index<T>(bindings: Bindings<T>) {
  const map = new Map<T, string[]>();
  for (const [action, codes] of Object.entries(bindings)) {
    for (const code of new Set(codes)) {
      const actions = map.get(code);
      if (actions) actions.push(action);
      else map.set(code, [action]);
    }
  }
  return map;
}

// A circular dead zone with continuous response all the way to the rim.
function analog(out: Point, x: number, y: number, dead: number) {
  const r = Math.hypot(x, y);
  const scale = r > dead ? (Math.min(r, 1) - dead) / ((1 - dead) * r) : 0;
  out.x = x * scale;
  out.y = y * scale;
}

function editing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return el?.isContentEditable || el?.closest?.('input,textarea,select');
}

interface Contact {
  element: HTMLElement;
  action: string;
  x: number;
  y: number;
  moved: boolean;
  time: number;
  buttons: number;
  click: boolean;
  dragButton: number | null;
  relativeMoves?: boolean;
}

/** Sample once per frame before simulation. Move is right/forward, look is
 * right/down in radians this frame. Even down + up between frames produces a press. */
export function controls({
  surface, stick, nub, drag = 'look', radius, buttons = {}, keys = {}, mouse = {}, pad = {},
  settings = {}, onGesture, mouseHold, onDrag, turnRate = { x: 2.7, y: 1.74 }, mouseScale = .0025, touchSpan = 2.4,
}: ControlOptions) {
  const doc = surface.ownerDocument;
  const win = doc.defaultView!;
  const controller = new AbortController();
  const { signal } = controller;
  const bindings: Bindings<string> = { ...directions, ...keys, ...settings.bindings };
  let keyboard = index(bindings);
  const mouseButtons = index(mouse);
  const primary = mouseButtons.get(0) ?? [];
  // PointerEvent.buttons lists secondary before auxiliary, unlike .button.
  const masks = [1, 4, 2, 8, 16];
  const gameButtons = Object.entries(pad).map(([action, codes]) => ({ action, codes, down: false, blocked: false }));
  const downKeys = new Map<string, string[]>();
  const contacts = new Map<number, Contact>();
  const counts = new Map<string, number>();
  let frame = new Map<string, number>(), pending = new Map<string, number>();
  const move = { x: 0, y: 0 }, look = { x: 0, y: 0 }, turn = { x: 0, y: 0 };
  const stickState = { x: 0, y: 0, dx: 0, dy: 0 };
  const thumb = { x: 0, y: 0 }, axis = { x: 0, y: 0 };
  let tap: Point | null = null, nextTap: Point | null = null;
  let steering: Contact | undefined, orbit: Contact | undefined, mouseContact: Contact | undefined;
  let dx = 0, dy = 0, travel = 60, touchScale = 0;
  let touch = win.matchMedia('(pointer: coarse)').matches;
  let source: 'keyboard' | 'pad' | 'mouse' | 'touch' = touch ? 'touch' : 'mouse';
  let focused = true;
  let acquiring = false, cancelLock = false, deferredClick = false;
  const floating = drag === 'move';
  const locked = () => doc.pointerLockElement === surface;
  const held = (action: string) => counts.has(action);

  function queue(action: string, edge: number) {
    pending.set(action, (pending.get(action) ?? 0) | edge);
  }

  function click(action: string) {
    if (!held(action)) queue(action, PRESS | RELEASE);
  }

  function change(action: string, down: boolean, cancelled = false) {
    const n = (counts.get(action) ?? 0) + (down ? 1 : -1);
    if (down && n === 1) queue(action, PRESS);
    if (!n) queue(action, cancelled ? CANCEL : RELEASE);
    if (n) counts.set(action, n);
    else counts.delete(action);
    if (Object.hasOwn(buttons, action)) buttons[action]!.classList.toggle('pressed', n > 0);
  }

  function remap(action: string, codes: readonly string[]) {
    bindings[action] = codes;
    keyboard = index(bindings);
    for (const [code, actions] of downKeys) {
      if (actions.includes(action) && !codes.includes(code)) {
        downKeys.set(code, actions.filter(a => a !== action));
        change(action, false, true);
      }
    }
  }

  /** Claim a single sampled edge without disturbing holds or the other edges of a fast tap. */
  function consume(action: string, edge: keyof typeof edges = 'pressed') {
    const flags = frame.get(action) ?? 0;
    if (!(flags & edges[edge])) return false;
    frame.set(action, flags & ~edges[edge]);
    return true;
  }

  /** Text for both a visible prompt and its accessible name. Reflects remaps immediately. */
  function hint(action: string, device = source): string {
    if (device === 'touch') {
      const button = buttons[action];
      return button?.getAttribute('aria-label') || button?.textContent?.trim() || action;
    }
    if (device === 'pad' && pad[action]?.length) return `Gamepad button ${pad[action][0]}`;
    if (device === 'mouse' && mouse[action]?.length) return `Mouse button ${mouse[action][0]! + 1}`;
    return bindings[action]?.[0]?.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z])/g, '$1 $2') || action;
  }

  win.addEventListener('keydown', e => {
    const actions = keyboard.get(e.code);
    if (!actions || editing(e.target) || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.code === 'Space' || e.code === 'Enter') && (e.target as HTMLElement)?.closest?.('button')) return;
    e.preventDefault();
    if (e.repeat || downKeys.has(e.code)) return;
    source = 'keyboard';
    downKeys.set(e.code, actions);
    for (const action of actions) change(action, true);
    onGesture?.(actions[0]!);
  }, { signal });
  win.addEventListener('keyup', e => {
    const actions = downKeys.get(e.code);
    if (!actions) return;
    downKeys.delete(e.code);
    for (const action of actions) change(action, false);
  }, { signal });

  function steer(c: Contact, x: number, y: number) {
    let sx = x - c.x, sy = y - c.y;
    const r = Math.hypot(sx, sy);
    if (r > travel) {
      sx *= travel / r;
      sy *= travel / r;
      // Slide the base along with a long drag so reversing feels immediate.
      if (floating) { c.x = x - sx; c.y = y - sy; }
    }
    stickState.x = c.x; stickState.y = c.y;
    stickState.dx = sx / travel; stickState.dy = sy / travel;
    analog(thumb, stickState.dx, -stickState.dy, .1);
    if (floating && stick) stick.style.transform = `translate(${c.x}px,${c.y}px)`;
    if (nub) nub.style.transform = `translate(${sx}px,${sy}px)`;
  }

  function beginStick(c: Contact, e: PointerEvent) {
    steering = c;
    const box = !floating && stick?.getBoundingClientRect();
    travel = (typeof radius === 'function' ? radius() : radius) ?? 60;
    if (box && box.width) {
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (c.element === stick || Math.hypot(c.x - x, c.y - y) <= box.width / 2) {
        c.x = x; c.y = y;
        c.moved = true; // A pad press isn't a world tap.
      }
      if (radius === undefined) travel = Math.max(1, (box.width - (nub?.offsetWidth ?? 0)) / 2);
    }
    if (floating && stick) stick.hidden = false;
    steer(c, e.clientX, e.clientY);
  }

  function mouseState(c: Contact, buttons: number, cancelled = false) {
    const changed = c.buttons ^ buttons;
    for (const [code, actions] of mouseButtons) {
      const mask = masks[code]!;
      if (changed & mask) for (const action of actions) change(action, !!(buttons & mask), cancelled);
    }
    c.buttons = buttons;
    if (c.dragButton !== null && !(buttons & masks[c.dragButton]!)) c.dragButton = null;
  }

  function dragBy(c: Contact, x: number, y: number, type: string) {
    if (!onDrag || !(x || y)) return;
    if (c.element === surface) {
      for (const action of mouseButtons.get(c.dragButton!)!) onDrag(action, x, y, type);
    } else onDrag(c.action, x, y, type);
  }

  function dragTo(c: Contact, e: PointerEvent) {
    if (locked() && e.pointerType === 'mouse') {
      // Some browsers suppress compatibility mousemove after a cancelled pointerdown.
      if (e.type === 'pointermove' && (e.movementX || e.movementY)) c.relativeMoves = true;
      dragBy(c, e.movementX, e.movementY, e.pointerType);
    } else {
      dragBy(c, e.clientX - c.x, e.clientY - c.y, e.pointerType);
      c.x = e.clientX; c.y = e.clientY;
    }
  }

  function pointerDown(e: PointerEvent, element: HTMLElement, action: string) {
    if (editing(e.target) || contacts.has(e.pointerId)) return;
    e.preventDefault();
    e.stopPropagation();
    const button = element !== surface && element !== stick;
    if (button && onDrag) {
      for (const contact of contacts.values()) if (contact.element === element) return;
    }
    // Cancelling the browser's default focus transfer must not strand keys in the host frame.
    if (!doc.hasFocus() || doc.activeElement !== surface) surface.focus({ preventScroll: true });
    touch = e.pointerType === 'touch';
    source = touch ? 'touch' : 'mouse';
    const c: Contact = { element, action, x: e.clientX, y: e.clientY, moved: false,
      time: e.timeStamp, buttons: 0, click: false, dragButton: null };
    contacts.set(e.pointerId, c);
    if (e.pointerType === 'mouse') mouseContact = c;
    change(action, true);
    if (button) {
      if (onDrag) c.dragButton = e.button;
    } else if (!touch && element === surface && mouseButtons.has(e.button)
      && (mouseHold?.(e.button) ?? (onDrag && (locked() || e.button !== 0)))) {
      c.dragButton = e.button;
      mouseState(c, masks[e.button]!);
    } else {
      const box = surface.getBoundingClientRect();
      const left = c.x < box.left + box.width / 2;
      if (floating || element === stick || (touch && left !== (settings.hand === 'left'))) {
        if (!steering) beginStick(c, e);
      } else if (!locked() && !orbit) {
        orbit = c;
        touchScale = touchSpan / Math.max(1, Math.min(box.width, box.height));
      }
      // Reserve an unlocked primary drag for looking; only a click should fire.
      if (!touch && element === surface) {
        c.click = !locked() && e.button === 0;
        if (!c.click) mouseState(c, masks[e.button] ?? 0);
      }
    }
    if (!touch) onGesture?.(action);
    // A lock request releases pointer capture; don't mistake that transition for cancellation.
    if (!locked() && !acquiring && contacts.has(e.pointerId)) element.setPointerCapture(e.pointerId);
  }

  const hadTabIndex = surface.hasAttribute('tabindex');
  if (!hadTabIndex) surface.tabIndex = -1;
  const styles = new Map<HTMLElement, string>();
  function bind(element: HTMLElement, action: string) {
    styles.set(element, element.style.touchAction);
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', e => pointerDown(e, element, action), { signal });
    element.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  }
  bind(surface, 'pointer');
  if (stick && !floating) bind(stick, 'pointer');
  for (const [action, button] of Object.entries(buttons)) {
    bind(button, action);
    button.addEventListener('click', e => {
      if (e.detail !== 0) return; // Keyboard or assistive activation, not a second pointer press.
      source = 'keyboard';
      click(action);
      onGesture?.(action);
    }, { signal });
  }

  win.addEventListener('mousemove', e => {
    if (!locked()) return;
    source = 'mouse';
    if (mouseContact && mouseContact.dragButton !== null) {
      if (!mouseContact.relativeMoves) dragBy(mouseContact, e.movementX, e.movementY, 'mouse');
    } else {
      dx += e.movementX * mouseScale;
      dy += e.movementY * mouseScale;
    }
  }, { signal });
  win.addEventListener('pointermove', e => {
    const c = contacts.get(e.pointerId);
    if (!c) return;
    source = e.pointerType === 'touch' ? 'touch' : 'mouse';
    if (c.dragButton !== null) dragTo(c, e);
    // Chording a second mouse button sends pointermove, not another pointerdown.
    if (e.pointerType === 'mouse' && e.button >= 0 && c.element === surface && e.buttons) {
      c.click = false;
      mouseState(c, e.buttons);
    }
    if (c.dragButton !== null) return;
    const x = e.clientX - c.x, y = e.clientY - c.y;
    if (Math.hypot(x, y) > (e.pointerType === 'touch' ? 8 : 4)) c.moved = true;
    if (c === steering) steer(c, e.clientX, e.clientY);
    if (c === orbit && c.moved && !locked()) {
      const scale = e.pointerType === 'touch' ? touchScale : mouseScale;
      dx += x * scale;
      dy += y * scale;
      c.x = e.clientX; c.y = e.clientY;
    }
  }, { signal });

  function release(id: number, c: Contact, cancelled: boolean) {
    contacts.delete(id);
    if (c.element.hasPointerCapture(id)) c.element.releasePointerCapture(id);
    if (c === steering) {
      steering = undefined;
      thumb.x = thumb.y = 0;
      if (nub) nub.style.transform = '';
      if (floating && stick) stick.hidden = true;
    }
    if (c === orbit) {
      orbit = undefined;
      if (cancelled) dx = dy = 0;
    }
    if (c === mouseContact) mouseContact = undefined;
    change(c.action, false, cancelled);
    if (c.buttons) mouseState(c, 0, cancelled);
  }

  function end(e: PointerEvent) {
    const c = contacts.get(e.pointerId);
    if (!c) return;
    const up = e.type === 'pointerup', finger = e.pointerType === 'touch';
    if (up && c.dragButton !== null) dragTo(c, e);
    if (up && c.element === surface && !c.moved && !locked() && !floating) {
      const distance = Math.hypot(e.clientX - c.x, e.clientY - c.y);
      if (finger && distance <= 8 && e.timeStamp - c.time <= 260) nextTap = { x: e.clientX, y: e.clientY };
      if (c.click && distance <= 4) {
        if (acquiring) deferredClick = true;
        else for (const action of primary) click(action);
      }
    }
    release(e.pointerId, c, !up);
    if (up && finger) onGesture?.(c.action);
  }
  win.addEventListener('pointerup', end, { signal });
  win.addEventListener('pointercancel', end, { signal });
  win.addEventListener('lostpointercapture', end, { signal });

  function clear(interrupted: boolean) {
    deferredClick = false;
    frame.clear();
    // Blur, visibility loss and pagehide can all arrive before the next sample.
    for (const [action, flags] of pending) pending.set(action, flags & CANCEL);
    for (const [id, c] of contacts) release(id, c, true);
    for (const b of gameButtons) {
      if (b.down) b.blocked = true;
      b.down = false;
    }
    for (const button of Object.values(buttons)) button.classList.remove('pressed');
    if (interrupted) {
      for (const action of counts.keys()) queue(action, CANCEL);
    } else pending.clear();
    downKeys.clear(); counts.clear();
    tap = nextTap = null;
    move.x = move.y = turn.x = turn.y = look.x = look.y = dx = dy = 0;
  }
  const reset = () => clear(false);
  const interrupt = () => clear(true);
  win.addEventListener('blur', () => { focused = false; interrupt(); }, { signal });
  win.addEventListener('focus', () => { focused = true; }, { signal });
  win.addEventListener('pagehide', interrupt, { signal });
  doc.addEventListener('visibilitychange', interrupt, { signal });
  function denied() {
    acquiring = false;
    if (deferredClick) for (const action of primary) click(action);
    deferredClick = false;
  }
  doc.addEventListener('pointerlockerror', denied, { signal });
  doc.addEventListener('pointerlockchange', () => {
    acquiring = deferredClick = false;
    if (!locked()) clear(true);
    else if (cancelLock) doc.exitPointerLock();
  }, { signal });

  let poll = typeof win.navigator.getGamepads === 'function';
  let padIndex: number | null = null;
  function gamepad() {
    if (!poll || !focused || doc.hidden) return;
    try {
      for (const device of win.navigator.getGamepads()) if (device?.connected) return device;
    } catch (error) {
      if ((error as DOMException).name !== 'SecurityError') throw error;
      poll = false; // Permissions policy may forbid gamepads in an embed.
    }
  }

  function update(dt: number) {
    const device = gamepad();
    const index = device ? device.index : null;
    if (!device && source === 'pad') source = touch ? 'touch' : 'keyboard';
    for (const b of gameButtons) {
      if (b.down && index !== padIndex) {
        b.down = false;
        change(b.action, false, true);
      }
      let down = false;
      if (device) for (const i of b.codes) if (device.buttons[i]?.pressed) { down = true; break; }
      if (!down && focused && !doc.hidden) b.blocked = false;
      if (down !== b.down && !b.blocked) {
        b.down = down;
        if (down) source = 'pad';
        change(b.action, down);
      }
    }
    padIndex = index;
    let x = thumb.x + Number(held('right')) - Number(held('left'));
    let y = thumb.y + Number(held('forward')) - Number(held('back'));
    turn.x = turn.y = 0;
    if (device) {
      const a = device.axes;
      analog(axis, a[0] ?? 0, -(a[1] ?? 0), .16);
      x += axis.x; y += axis.y;
      analog(turn, a[2] ?? 0, a[3] ?? 0, .16);
      if (axis.x || axis.y || turn.x || turn.y) source = 'pad';
    }
    analog(move, x, y, 0);
    turn.x = Math.min(1, Math.max(-1, turn.x + Number(held('lookRight')) - Number(held('lookLeft'))));
    turn.y = Math.min(1, Math.max(-1, turn.y + Number(held('lookDown')) - Number(held('lookUp'))));
    const sensitivity = settings.sensitivity ?? 1;
    look.x = (dx + turn.x * dt * turnRate.x) * sensitivity;
    look.y = (dy + turn.y * dt * turnRate.y) * sensitivity * (settings.invertY ? -1 : 1);
    dx = dy = 0;
    tap = nextTap; nextTap = null;
    const old = frame;
    frame = pending; pending = old; pending.clear();
  }

  function unlock() {
    cancelLock = acquiring;
    if (locked()) doc.exitPointerLock();
  }
  return {
    move, look, turn, update, held, remap, reset, unlock, consume, hint,
    pressed: (action: string) => !!((frame.get(action) ?? 0) & PRESS),
    released: (action: string) => !!((frame.get(action) ?? 0) & RELEASE),
    cancelled: (action: string) => !!((frame.get(action) ?? 0) & CANCEL),
    get device() { return source; },
    /** Client-space base and normalized screen displacement, before the dead zone. */
    get stick() { return steering ? stickState : null; },
    /** A short, still surface touch in client pixels, or null. */
    get tap() { return tap; },
    get touch() { return touch; },
    get locked() { return locked(); },
    /** Call during a desktop user gesture. Unsupported, denied or escaped lock leaves drag enabled. */
    lock() {
      if (locked() || acquiring || touch || !surface.requestPointerLock) return;
      acquiring = true;
      cancelLock = false;
      try {
        surface.requestPointerLock()?.then(() => {
          if (signal.aborted && locked()) doc.exitPointerLock();
        }, denied);
      } catch {
        // Older implementations can reject synchronously, including in sandboxed frames.
        denied();
      }
    },
    dispose() {
      controller.abort();
      poll = false;
      reset(); unlock();
      if (!hadTabIndex) surface.removeAttribute('tabindex');
      for (const [element, value] of styles) element.style.touchAction = value;
    },
  };
}
