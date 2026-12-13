import { kadrum } from './kadrum.min.js';
import { controls, interactionFocus, pauseState, preferences } from './mechanics.min.js';
import { radialHold, touchLayout } from './touch.min.js';
import { paintReef } from './reef.js';

const k = kadrum({ id: 'kadrum.example.soundings' });
const prefs = preferences('soundings');
const { settings } = prefs;
const el = id => document.getElementById(id);
const surface = el('water'), stick = el('stick'), nub = el('nub');
const buttons = { shutter: el('shutter'), filter: el('filter') };
const manta = el('manta'), sub = el('sub'), light = el('light'), sight = el('sight');
const meter = el('progress'), message = el('message'), cancel = el('cancel'), menu = el('wheel');
const wheel = radialHold({ count: 3 });
const pick = interactionFocus();
const lens = { x: 0, y: 0, z: 0 };
const target = { id: 'ray', x: 0, y: 0, z: 0, reach: 0 };
const subjects = [target];
const poses = [[.54, .42], [.33, .35], [.65, .49]];
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
let instant = false;
// Native keyboard and assistive clicks have no hold interval.
buttons.shutter.addEventListener('click', event => { instant = event.detail === 0; });
let filter = 0, slide = 0, filterX = 0, filterY = 0;
let w, h, unit, span, hull, time = 0, last = 0;
let x = .29, y = .63, aimX = .54, aimY = .42, frames = 0;
let playing = false, shooting = false, armed = false, note = '', until = 0;
const input = controls({
  surface, stick, nub, buttons, settings,
  keys: {
    left: ['KeyA'], right: ['KeyD'], forward: ['KeyW'], back: ['KeyS'],
    lookLeft: ['ArrowLeft'], lookRight: ['ArrowRight'], lookUp: ['ArrowUp'], lookDown: ['ArrowDown'],
    shutter: ['Space', 'Enter'], filter: ['KeyF'], cancel: ['Escape'],
  },
  pad: { shutter: [0], filter: [2], cancel: [1] },
  mouseScale: .004, touchSpan: 1.8,
  onDrag(action, dx, dy) {
    if (action === 'shutter') slide -= dy;
    if (action === 'filter') { filterX += dx; filterY += dy; }
  },
});

function stopShot() {
  shooting = armed = false;
  slide = 0;
  pick.cancel();
}

function interrupt() {
  input.reset();
  stopShot();
  wheel.cancel();
  filterX = filterY = 0;
  cancel.hidden = menu.hidden = true;
}

const rest = pauseState(k, paused => {
  interrupt();
  if (playing) {
    if (paused) k.gameplayStop();
    else k.gameplayStart();
  }
});

function layout() {
  interrupt();
  w = innerWidth; h = innerHeight;
  unit = Math.min(w, h);
  span = Math.min(.9 * w, .795 * h);
  hull = unit * (w < h ? .34 : .26);
  const css = getComputedStyle(document.body);
  const insets = {
    left: parseFloat(css.paddingLeft), right: parseFloat(css.paddingRight),
    top: parseFloat(css.paddingTop), bottom: parseFloat(css.paddingBottom),
  };
  const small = w - insets.left - insets.right < 320 || h - insets.top - insets.bottom < 170;
  const { targets, stick: pad, duration } = touchLayout(w, h, Object.keys(buttons), {
    hand: settings.hand, reducedMotion: settings.reducedMotion, insets,
    padding: small ? 8 : Math.max(20, unit * .06), size: small ? 48 : 64, stick: small ? 72 : 112, gap: 12,
  });
  function place(node, { x, y, size }) {
    Object.assign(node.style, { width: `${size}px`, height: `${size}px`, left: `${x - size / 2}px`, top: `${y - size / 2}px` });
  }
  place(stick, pad);
  for (const t of targets) place(buttons[t.action], t);
  place(cancel, { ...targets[0], y: targets[0].y - 88 });
  document.body.style.setProperty('--duration', `${duration}s`);
  manta.style.width = `${span}px`;
  sub.style.width = `${hull}px`;
  paintReef(el('reef'), w, h);
}

el('swap').onclick = () => {
  prefs.set({ hand: settings.hand === 'left' ? 'right' : 'left' });
  layout();
};
addEventListener('resize', layout);
layout();

function notice(text) {
  note = text;
  until = time + 1.15;
}

function setCount(value) {
  frames = value;
  el('count').textContent = `0${value}`;
}

function updateFilter(dt) {
  if (input.consume('filter', 'cancelled')) wheel.cancel();
  else if (input.held('filter') || input.released('filter')) {
    wheel.step(dt, filterX, filterY);
    if (input.consume('filter', 'released')) {
      const chosen = wheel.open ? wheel.release() : (filter + 1) % 3;
      if (chosen !== null) {
        filter = chosen;
        document.body.dataset.filter = filter;
        notice(`${menu.children[filter].textContent} lens`);
      }
      wheel.cancel();
    }
  }
  if (!input.held('filter')) filterX = filterY = 0;
  menu.hidden = !wheel.open;
  if (wheel.open) for (let i = 0; i < 3; i++) menu.children[i].classList.toggle('active', i === wheel.index);
}

function updateShot(dt, centred) {
  const clicked = instant && input.pressed('shutter');
  instant = false;
  if (input.consume('cancel') || input.consume('shutter', 'cancelled') || (slide >= 56 && input.released('shutter'))) {
    stopShot();
    notice('Cancelled');
    return;
  }
  if (input.pressed('shutter')) {
    shooting = !!centred;
    if (!centred) notice('Aim at the ray');
  }
  if (!shooting) { slide = 0; return; }
  if (!armed) {
    const phase = pick.hold(input, 'shutter', dt, clicked ? 0 : .65);
    if (phase === 'cancelled') {
      stopShot();
      notice(centred ? 'Hold until the ring fills' : 'Lost focus');
      return;
    }
    armed = phase === 'complete';
  }
  if (armed && (!centred || clicked || input.consume('shutter', 'released'))) {
    stopShot();
    if (!centred) notice('Lost focus');
    else {
      setCount(frames + 1);
      notice('Frame saved');
      if (frames === 3) {
        playing = false;
        k.gameplayStop();
        k.complete({ frames });
      }
    }
  }
}

function update(dt) {
  input.update(dt);
  if (rest.paused) return;
  if (!playing && (input.pressed('pointer') || input.pressed('shutter') || input.pressed('filter') || input.move.x || input.move.y)) {
    if (frames === 3) setCount(0);
    k.gameplayStart();
    playing = true;
  }
  if (playing) time += dt;
  const motion = settings.reducedMotion ? 0 : time;
  const view = frames % 3;
  x = clamp(x + input.move.x * unit / w * dt * .34, .1, .84);
  y = clamp(y - input.move.y * unit / h * dt * .34, .19, .81);
  aimX = clamp(aimX + input.look.x * unit / w * .42, .04, .96);
  aimY = clamp(aimY + input.look.y * unit / h * .42, .08, .9);
  lens.x = aimX * w; lens.y = aimY * h;
  // Steering changes the framing, independently of moving the focus point.
  target.x = w * poses[view][0] + unit * (.036 * Math.sin(motion * .75) - (x - .29) * .22);
  target.y = h * poses[view][1] + unit * (.024 * Math.sin(motion * 1.3) - (y - .63) * .22);
  target.reach = span * .144;
  const centred = pick(lens, subjects);
  updateFilter(dt);
  updateShot(dt, centred);
  const overCancel = shooting && slide >= 56;
  const status = frames === 3 ? 'Survey complete · Tap to replay' :
    overCancel ? 'Release to cancel' : armed ? 'Release to photograph' : shooting ? 'Focusing…' :
    time < until ? note : !centred ? 'Aim at the ray' : input.device === 'pad' ? `Hold ${input.hint('shutter')}` : 'Hold shutter to focus';
  if (message.value !== status) message.value = status;
  cancel.hidden = !shooting;
  cancel.classList.toggle('active', overCancel);
  stick.classList.toggle('pressed', !!input.stick);
  sight.classList.toggle('ready', armed);
  meter.style.strokeDashoffset = 200 * (1 - pick.progress);
  const sx = x * w, sy = y * h + Math.sin(motion * 1.75) * 3;
  const angle = Math.atan2(lens.y - sy, lens.x - sx);
  const side = Math.cos(angle) >= 0 ? 1 : -1;
  const tilt = side === 1 ? angle : Math.atan2(sy - lens.y, sx - lens.x);
  sub.style.transform = `translate(${sx}px,${sy}px) translate(-50%,-50%) rotate(${tilt}rad) scaleX(${side})`;
  manta.style.transform = `translate(${target.x}px,${target.y}px) translate(-50%,-50%) rotate(${Math.sin(motion) * 3 - 7}deg) scaleX(${view === 1 ? -1 : 1})`;
  sight.style.transform = `translate(${lens.x}px,${lens.y}px) translate(-50%,-50%)`;
  light.style.transform = `translate(${sx}px,${sy}px) rotate(${angle}rad)`;
  light.style.width = `${Math.hypot(lens.y - sy, lens.x - sx) * 1.32}px`;
}

function frame(now) {
  update(Math.min(.05, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
k.ready();
