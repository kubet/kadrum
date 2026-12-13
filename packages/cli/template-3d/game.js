// Sail between the islands and collect every sunstone in a single day.
import { kadrum } from './kadrum.min.js';
import { adaptiveQuality, character, controls, pauseState, preferences, progress, thirdPerson } from './mechanics.min.js';
import { bay } from './bay.js';

const id = '{{id}}';
const k = kadrum({ id, optional: ['storage'] });
const $ = name => document.getElementById(name);
const canvas = $('game');
if (!canvas.getContext('webgl2', { antialias: true })) {
  $('goal').textContent = 'This game needs a browser with WebGL 2 enabled.';
  $('cta').hidden = $('guide').hidden = true;
  k.error(new Error('WebGL 2 unavailable'));
} else play();

function play() {
  const day = 55;
  const islands = [ // x, z, radius in metres
    [-9,-13,4], [12,-10,3.8], [-3,-31,6], [25,-30,5], [21,3,5], [-15,8,4], [-7,24,3],
    [-34,-4,6], [-28,26,6], [17,35,6], [42,13,5], [43,-12,4], [1,11,3.3], [-28,-32,4],
  ];
  const stones = [[0,-10], [11,-23], [31,-15], [30,12], [4,27], [-25,12], [-26,-19]];
  const collected = new Set();
  const player = character({ run: 7, sprint: 15, acceleration: 25, brake: 19, turnRate: 6 });
  player.y = 0;
  const view = bay(canvas, islands, stones);
  const camera = () => thirdPerson({ arm: 7.6, height: 2.4, shoulder: .95, pitch: .26, raycast: view.raycast });
  let rig = camera();
  const prefs = preferences(id), { settings } = prefs;
  const quality = adaptiveQuality();
  const record = progress(id, k, 'fastest');
  let best = record.load()?.value ?? Infinity;
  record.remote().then(saved => { if (saved) best = Math.min(best, saved.value); });
  let state = 'title', active = false, time = 0, left = day, cooldown = 0;
  let audio, master, muted = false;

  const pause = pauseState(k, sync);
  const input = controls({
    surface: canvas, stick: $('stick'), nub: $('knob'), settings,
    keys: { boost: ['Space', 'Enter'], pause: ['KeyP', 'Escape'] },
    pad: { boost: [0], pause: [9] },
    buttons: { boost: $('boost'), pause: $('pause'), volume: $('volume'), quality: $('quality'),
      invert: $('invert'), sensitivity: $('sensitivity') },
    onGesture(action) {
      if (!pause.has('host') && !pause.has('graphics') && (action === 'pointer' || action === 'boost')) input.lock();
      if (!audio && window.AudioContext) {
        audio = new AudioContext();
        master = audio.createGain();
        master.connect(audio.destination);
        volume();
      }
      if (audio?.state === 'suspended') audio.resume();
    },
  });
  function volume() {
    if (master) master.gain.value = muted || pause.paused ? 0 : settings.volume;
  }
  function chime(hz) {
    if (!audio) return;
    const note = audio.createOscillator(), envelope = audio.createGain(), now = audio.currentTime;
    note.frequency.value = hz;
    envelope.gain.setValueAtTime(.14, now);
    envelope.gain.exponentialRampToValueAtTime(.0001, now + .55);
    note.connect(envelope).connect(master);
    note.start();
    note.stop(now + .56);
  }
  k.on('mute', () => { muted = true; volume(); });
  k.on('unmute', () => { muted = false; volume(); });
  canvas.addEventListener('webglcontextlost', () => pause.set('graphics', true));
  canvas.addEventListener('webglcontextrestored', () => pause.set('graphics', false));

  function settingsMenu() {
    $('quality').textContent = `Quality: ${settings.quality}`;
    $('volume').textContent = `Sound: ${settings.volume ? 'on' : 'off'}`;
    $('invert').textContent = `Invert Y: ${settings.invertY ? 'on' : 'off'}`;
    $('sensitivity').textContent = `Look: ${settings.sensitivity}×`;
  }
  function sync() {
    const playing = state === 'sail' && !pause.paused;
    if (active !== playing) {
      active = playing;
      if (active) k.gameplayStart();
      else k.gameplayStop();
    }
    if (!active) {
      input.unlock();
      input.reset();
    }
    volume();
    $('hud').hidden = !active;
    $('panel').hidden = active;
    $('settings').hidden = !pause.has('player');
    if (state === 'sail' && pause.paused) {
      $('title').textContent = 'Paused';
      $('goal').textContent = `${collected.size} of ${stones.length} sunstones · ${Math.ceil(left)}s left`;
      $('cta').textContent = pause.has('graphics') ? 'Restoring graphics' : pause.has('host') ? 'Waiting for host' : 'Tap or press Space to resume';
      settingsMenu();
    }
  }
  function begin() {
    state = 'sail';
    player.stop();
    player.x = player.z = player.yaw = 0;
    rig = camera();
    left = day;
    cooldown = 0;
    collected.clear();
    $('count').textContent = `0 / ${stones.length}`;
    sync();
  }
  function finish() {
    state = 'over';
    sync();
    const won = collected.size === stones.length;
    const seconds = day - left;
    const faster = won && seconds < best;
    if (faster) record.save(best = seconds);
    $('title').textContent = won ? faster ? 'New record!' : 'Sunlit bay' : 'Dusk fell';
    $('goal').textContent = won ? `All seven in ${seconds.toFixed(1)}s · Best ${best.toFixed(1)}s` : `${collected.size} of ${stones.length} sunstones found`;
    $('cta').textContent = 'Tap or press Space to sail again';
    k.complete({ won, seconds, stones: collected.size });
  }
  function menu() {
    if (pause.has('host') || pause.has('graphics') || pause.has('hidden')) return;
    if (state === 'sail' && input.pressed('pause')) pause.set('player', !pause.has('player'));
    else if (input.pressed('pointer') || input.pressed('boost')) {
      if (pause.has('player')) pause.set('player', false);
      else begin();
    } else if (pause.has('player')) {
      if (input.pressed('quality')) prefs.set({ quality: { auto: 'low', low: 'high', high: 'auto' }[settings.quality] });
      else if (input.pressed('volume')) prefs.set({ volume: settings.volume ? 0 : 1 });
      else if (input.pressed('invert')) prefs.set({ invertY: !settings.invertY });
      else if (input.pressed('sensitivity')) prefs.set({ sensitivity: settings.sensitivity >= 2 ? .5 : settings.sensitivity + .5 });
      else return;
      settingsMenu();
    }
  }

  const forward = { x: 0, y: 1 }, stride = { sprint: false }, framing = { moving: false, arm: 7.6 };
  function sail(dt, boost) {
    left = Math.max(0, left - dt);
    cooldown = Math.max(0, cooldown - dt);
    if (!cooldown && boost) {
      cooldown = 3;
      chime(220);
    }
    stride.sprint = cooldown > 2.15;
    const move = stride.sprint && !input.move.x && !input.move.y ? forward : input.move;
    player.step(dt, move, rig.yaw, stride);
    for (const [x, z, radius] of islands) {
      const dx = player.x - x, dz = player.z - z, d = Math.hypot(dx, dz);
      if (d < radius + .9) {
        player.x = x + dx * (radius + .9) / d;
        player.z = z + dz * (radius + .9) / d;
      }
    }
    const range = Math.hypot(player.x, player.z);
    if (range > 55) {
      player.x *= 55 / range;
      player.z *= 55 / range;
    }
    // Recentre on a straight run, not continuously into a held diagonal.
    framing.moving = move.y > .5 && Math.abs(move.x) < .1;
    framing.arm = 7.6 + player.speed * .065;
    rig.step(dt, player, input.look, framing);

    let closest = Infinity, angle = 0;
    for (let i = 0; i < stones.length; i++) {
      if (collected.has(i)) continue;
      const dx = stones[i][0] - player.x, dz = stones[i][1] - player.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.2) {
        collected.add(i);
        chime(392 * 2 ** (collected.size / 6));
        $('count').textContent = `${collected.size} / ${stones.length}`;
      } else if (d < closest) {
        closest = d;
        angle = Math.atan2(dx, -dz) - rig.yaw;
      }
    }
    if (!left || collected.size === stones.length) return finish();
    $('needle').style.transform = `rotate(${angle}rad)`;
    const seconds = `${Math.ceil(left)}s`;
    if ($('clock').textContent !== seconds) $('clock').textContent = seconds;
    const label = cooldown ? `${Math.ceil(cooldown)}s` : 'Boost';
    if ($('boost').textContent !== label) {
      $('boost').textContent = label;
      $('boost').classList.toggle('wait', !!cooldown);
    }
    if ($('stick').hidden === input.touch) $('stick').hidden = !input.touch;
  }

  let last = performance.now(), scale = 1;
  const resize = () => view.resize(scale);
  addEventListener('resize', resize);
  resize();
  function frame(now) {
    const ms = Math.max(0, now - last), dt = Math.min(.05, ms / 1000);
    last = now;
    input.update(dt);
    const boost = active && input.pressed('boost');
    if (!active || input.pressed('pause')) menu();
    if (active) sail(dt, boost);
    if (!pause.paused) {
      time += dt;
      const next = quality.update(ms, settings.quality);
      if (scale !== next) {
        scale = next;
        resize();
      }
      if (state === 'title') {
        rig.yaw = -.54 + .23 * Math.sin(time * .22);
        rig.step(dt, player);
      }
      view.draw(time, 1 - left / day, player, rig, collected);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  k.ready();
}
