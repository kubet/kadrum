import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { check, decodePng, pngSize, shots } from '../packages/cli/dist/index.js';

it('kadrum shots: plays the game, saves distinct 1280x720 frames, lists them in kadrum.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-shots-'));
  await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
  const before = await readFile(join(dir, 'kadrum.json'), 'utf8');
  // Encode the game clock in pixels. A stalled renderer may advance by at most
  // 16 ms per frame; a second blind click would reset the clock.
  await writeFile(join(dir, 'index.html'), `<!doctype html><body><script type="module">
    import { kadrum } from './kadrum.min.js';
    const game = kadrum();
    let elapsed, last;
    addEventListener('pointerdown', () => {
      elapsed = 0;
      last = performance.now();
      game.gameplayStart();
    });
    function frame(t) {
      if (last !== undefined) {
        elapsed += Math.min(16, t - last);
        last = t;
        const v = Math.round(elapsed / 5);
        document.body.style.background = 'rgb(' + v + ',' + v + ',80)';
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    setTimeout(() => game.ready(), 32);
  </script>`);
  const r = await shots(dir, { format: 'png', spanMs: 1200, input: '0.1:press:PageDown' });
  expect(r.gameplayStart).toBe(true);
  expect(r.files).toEqual(['screenshots/1.png', 'screenshots/2.png', 'screenshots/3.png']);
  const frames = await Promise.all(r.files.map((f) => readFile(join(dir, f))));
  for (const [i, png] of frames.entries()) {
    expect(pngSize(png)).toEqual({ width: 1280, height: 720 });
    const { rgba } = decodePng(png);
    const elapsed = rgba[0]! * 5;
    expect(rgba.slice(-4)).toEqual(rgba.slice(0, 4));
    expect(Math.abs(elapsed - (i + 1) * 400)).toBeLessThanOrEqual(20);
  }

  // Only the new key changed, appended in the file's own style.
  const after = await readFile(join(dir, 'kadrum.json'), 'utf8');
  expect(after).toBe(before.replace(/\n}\n$/, ',\n  "screenshots": ["screenshots/1.png", "screenshots/2.png", "screenshots/3.png"]\n}\n'));
  const result = await check(dir);
  expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect(result.manifest?.screenshots).toEqual(r.files);
  await rm(dir, { recursive: true, force: true });
});

it('captures the player and falling blocks from a real canvas game before the first possible collision', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-canvas-'));
  try {
    await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
    const saveTo = await mkdtemp(join(dir, 'static-'));
    const { id } = JSON.parse(await readFile(join(dir, 'kadrum.json'), 'utf8'));
    const source = { id, name: 'Source title' };
    await writeFile(join(saveTo, 'kadrum.json'), JSON.stringify(source));
    const r = await shots(dir, { format: 'png', at: [600], saveTo });
    expect(JSON.parse(await readFile(join(saveTo, 'kadrum.json'), 'utf8'))).toEqual({ ...source, screenshots: r.files });
    expect(await readFile(join(saveTo, r.files[0]!))).toEqual(await readFile(join(dir, r.files[0]!)));
    expect(r.gameplayStart).toBe(true);
    const { rgba } = decodePng(await readFile(join(dir, r.files[0]!)));
    const colors = new Set<string>();
    for (let i = 0; i < rgba.length; i += 4 * 97) colors.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
    expect(colors).toContain('68,204,255');
    expect(colors).toContain('255,85,68');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('captures a touch viewport with a tap, without changing covers or the manifest', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-preview-'));
  try {
    await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
    const listing = await readFile(join(dir, 'kadrum.json'), 'utf8');
    await writeFile(join(dir, 'index.html'), `<!doctype html><body><script type="module">
      import { kadrum } from './kadrum.min.js';
      const game = kadrum();
      onpointerdown = e => {
        if (e.pointerType === 'touch' && navigator.maxTouchPoints && innerWidth === 844 && innerHeight === 390) {
          document.body.style.background = 'lime';
          game.gameplayStart();
        }
      };
      game.ready();
    </script>`);
    const output = join(dir, 'previews');
    const r = await shots(dir, { output, viewport: '844x390', touch: true, at: [100], format: 'png' });
    expect(r.gameplayStart).toBe(true);
    expect(r.perf).toBeUndefined();
    expect(r.files).toEqual([join(output, '844x390-1.png')]);
    const png = await readFile(r.files[0]!);
    expect(pngSize(png)).toEqual({ width: 844, height: 390 });
    expect(Array.from(decodePng(png).rgba.slice(0, 3))).toEqual([0, 255, 0]);
    expect(await readFile(join(dir, 'kadrum.json'), 'utf8')).toBe(listing);
    await expect(readFile(join(dir, 'screenshots/1.png'))).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('replays touch input in real time and counts WebGL 1 and 2 draws once per submission, not per instance', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-perf-'));
  try {
    await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), `<!doctype html><style>body{margin:0;touch-action:none}</style><body><script type="module">
      import { kadrum } from './kadrum.min.js';
      const game = kadrum();
      function context(kind) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 8;
        const gl = canvas.getContext(kind);
        const program = gl.createProgram();
        function attach(type, source) {
          const shader = gl.createShader(type);
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          gl.attachShader(program, shader);
        }
        attach(gl.VERTEX_SHADER, 'attribute float x; void main() { gl_Position=vec4(x,0.,0.,1.); gl_PointSize=1.; }');
        attach(gl.FRAGMENT_SHADER, 'void main() { gl_FragColor=vec4(1.); }');
        gl.linkProgram(program);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0]), gl.STATIC_DRAW);
        gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array([0]), gl.STATIC_DRAW);
        return gl;
      }
      const a = context('webgl'), b = context('webgl2');
      const angle = a.getExtension('ANGLE_instanced_arrays');
      const arrays = a.drawArrays.bind(a);
      let started = false, held = false;
      onpointerdown = e => {
        if (e.pointerType !== 'touch') return;
        if (!started) { started = true; game.gameplayStart(); }
        else held = e.clientX === 80;
      };
      onpointerup = () => { held = false; };
      function render() {
        document.body.style.background = held ? 'lime' : 'red';
        if (held) {
          arrays(a.POINTS, 0, 1);
          a.drawElements(a.POINTS, 1, a.UNSIGNED_BYTE, 0);
          angle.drawArraysInstancedANGLE(a.POINTS, 0, 1, 4);
          angle.drawElementsInstancedANGLE(a.POINTS, 1, a.UNSIGNED_BYTE, 0, 4);
          b.drawArrays(b.POINTS, 0, 1);
          b.drawElements(b.POINTS, 1, b.UNSIGNED_BYTE, 0);
          b.drawRangeElements(b.POINTS, 0, 0, 1, b.UNSIGNED_BYTE, 0);
          b.drawArraysInstanced(b.POINTS, 0, 1, 4);
          b.drawElementsInstanced(b.POINTS, 1, b.UNSIGNED_BYTE, 0, 4);
        }
        requestAnimationFrame(render);
      }
      requestAnimationFrame(render);
      game.ready();
    </script>`);
    const r = await shots(dir, {
      output: join(dir, 'previews'), viewport: '844x390', touch: true, format: 'png', perf: true,
      at: [800, 300], input: '0:touchstart:1:80:310,0.65:touchend:1',
    });
    const colors = await Promise.all(r.files.map(async file => Array.from(decodePng(await readFile(file)).rgba.slice(0, 3))));
    expect(colors).toEqual([[255, 0, 0], [0, 255, 0]]);
    expect(r.perf).toMatchObject({ viewport: '844x390', touch: true, durationMs: 800, drawCalls: { max: 9 } });
    expect(r.perf!.intervals).toBeGreaterThan(0);
    expect(r.perf!.frameMs!.p50).toBeGreaterThan(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('previews more than six moments of a single run with overlapping key holds in requested file order', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-keys-'));
  try {
    await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), `<!doctype html><body><script type="module">
      import { kadrum } from './kadrum.min.js';
      const game = kadrum(), held = new Set();
      function paint() {
        document.body.style.background = 'rgb(' + (held.has('KeyW') ? 255 : 0) + ',' + (held.has('ArrowRight') ? 255 : 0) + ',0)';
      }
      onkeydown = e => { held.add(e.code); paint(); };
      onkeyup = e => { held.delete(e.code); paint(); };
      onpointerdown = () => game.gameplayStart();
      game.ready();
    </script>`);
    const output = join(dir, 'previews');
    const r = await shots(dir, {
      output, viewport: '160x90', format: 'png', at: [600, 100, 200, 300, 400, 500, 700],
      input: '0:keydown:KeyW,0.2:keydown:ArrowRight,0.4:keyup:KeyW,0.6:keyup:ArrowRight',
    });
    const colors = await Promise.all(r.files.map(async file => Array.from(decodePng(await readFile(file)).rgba.slice(0, 3))));
    expect(colors).toEqual([[0, 0, 0], [255, 0, 0], [255, 255, 0], [255, 255, 0], [0, 255, 0], [0, 255, 0], [0, 0, 0]]);
    expect(r.files[6]).toBe(join(output, '160x90-7.png'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('drags one finger while a second presses and releases independently', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-fingers-'));
  try {
    await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), `<!doctype html><style>html { touch-action: none }</style><body><script type="module">
      import { kadrum } from './kadrum.min.js';
      const game = kadrum();
      const held = new Map();
      let touches = 0;
      function paint() {
        const [first = 0, second = 0] = held.values();
        document.body.style.background = 'rgb(' + first + ',' + second + ',' + touches + ')';
      }
      onpointerdown = e => {
        if (e.isTrusted && e.pointerType === 'touch') held.set(e.pointerId, e.clientX);
        paint();
      };
      onpointermove = e => { if (held.has(e.pointerId)) { held.set(e.pointerId, e.clientX); paint(); } };
      onpointerup = e => { held.delete(e.pointerId); paint(); };
      ontouchstart = ontouchend = e => { touches = e.touches.length; paint(); };
      game.ready();
      game.gameplayStart();
    </script>`);
    const r = await shots(dir, {
      output: join(dir, 'previews'), viewport: '240x120', touch: true, format: 'png',
      at: [100, 200, 300, 400, 500, 600],
      input: '0:touchstart:1:20:80,0.1:touchmove:1:60:80,0.2:touchstart:2:180:80,0.3:touchmove:1:90:80,0.4:touchend:2,0.5:touchmove:1:120:80,0.6:touchend:1',
    });
    const colors = await Promise.all(r.files.map(async file => Array.from(decodePng(await readFile(file)).rgba.slice(0, 3))));
    expect(colors).toEqual([[60, 0, 1], [60, 180, 2], [90, 180, 2], [90, 0, 1], [120, 0, 1], [0, 0, 0]]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('kadrum shots --at: WebP by default, one frame per requested moment, older numbered files replaced', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-shots-'));
  await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
  // Compare the same static scene in both formats, not different scores and random blocks.
  await writeFile(join(dir, 'index.html'), `<!doctype html>
    <style>
      html, body { height: 100%; margin: 0; background: #111; }
      body.play { background: radial-gradient(at 25% 25%, #fe9, #813 70%, #215); }
    </style>
    <script type="module">
      import { kadrum } from './kadrum.min.js';
      // Simulate an engine finishing after the short non-SDK probe. Use game
      // time so the test doesn't depend on a particular machine being busy.
      setTimeout(() => {
        const game = kadrum();
        addEventListener('pointerdown', () => {
          document.body.classList.add('play');
          game.gameplayStart();
        }, { once: true });
        game.ready();
      }, 1100);
    </script><body>`);
  const png = await shots(dir, { format: 'png', count: 1, spanMs: 100 });
  expect(png.gameplayStart).toBe(true);
  const reference = await readFile(join(dir, png.files[0]!));
  const { rgba, width } = decodePng(reference);
  expect(rgba[(180 * width + 320) * 4]).toBeGreaterThan(240); // lit centre, not the loading screen
  await writeFile(join(dir, 'screenshots/6.png'), 'unlisted artwork');
  const r = await shots(dir, { at: [500, 1500] });
  expect(r.gameplayStart).toBe(true);
  expect(r.files).toEqual(['screenshots/1.webp', 'screenshots/2.webp']);
  for (const file of r.files) {
    const webp = await readFile(join(dir, file));
    expect([webp.toString('latin1', 0, 4), webp.toString('latin1', 8, 12)]).toEqual(['RIFF', 'WEBP']);
    expect(webp.length).toBeLessThan(reference.length / 2);
  }
  await expect(readFile(join(dir, 'screenshots/1.png'))).rejects.toThrow();
  expect(await readFile(join(dir, 'screenshots/6.png'), 'utf8')).toBe('unlisted artwork');
  const result = await check(dir);
  expect(result.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  expect(result.manifest?.screenshots).toEqual(r.files);
  await rm(dir, { recursive: true, force: true });
});

it('does not replace covers with a stopped or restarted round, and keeps earlier automatic shots', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-stop-'));
  try {
    await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), `<!doctype html><body style="background:green"><script type="module">
      import { kadrum } from './kadrum.min.js';
      const game = kadrum();
      game.ready();
      game.gameplayStart();
      setTimeout(() => {
        game.gameplayStop();
        document.body.style.background = 'red';
        addEventListener('pointerdown', () => game.gameplayStart());
      }, 300);
    </script>`);
    const r = await shots(dir, { count: 2, spanMs: 400, format: 'png' });
    expect(r.stopped).toMatch(/gameplay-stop/);
    expect(r.files).toEqual(['screenshots/1.png']);
    const cover = await readFile(join(dir, r.files[0]!));
    expect(Array.from(decodePng(cover).rgba.slice(0, 3))).toEqual([0, 128, 0]);
    const before = await readFile(join(dir, 'kadrum.json'), 'utf8');
    await expect(shots(dir, { at: [100, 500], input: '0.4:click:50:50' })).rejects.toThrow(/gameplay-stop.*0\.5s/);
    expect(await readFile(join(dir, 'kadrum.json'), 'utf8')).toBe(before);
    expect(await readFile(join(dir, r.files[0]!))).toEqual(cover);

    const output = await mkdtemp(join(dir, 'previews-'));
    const preview = join(output, '160x90-1.png');
    await writeFile(preview, 'previous preview');
    await expect(shots(dir, { output, viewport: '160x90', format: 'png', at: [100, 200, 500] })).rejects.toThrow(/gameplay-stop/);
    expect(await readFile(preview, 'utf8')).toBe('previous preview');
    expect(await readdir(output)).toEqual(['160x90-1.png']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('plays timed input chronologically but lists the requested cover first without the SDK', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-input-'));
  try {
    await writeFile(join(dir, 'kadrum.json'), '{}');
    await writeFile(join(dir, 'index.html'), `<!doctype html><body><script>
      let x = 0, held = 0;
      const paint = () => document.body.style.background = 'rgb(' + x + ',' + held + ',0)';
      onpointermove = e => { if (e.buttons) { x = e.clientX; paint(); } };
      onpointerup = () => { x = 0; paint(); };
      onkeydown = e => { if (e.code === 'Space') { held = 255; paint(); } };
      onkeyup = () => { held = 0; paint(); };
    </script>`);
    const r = await shots(dir, {
      at: [200, 300, 100], format: 'png',
      input: '0:down:10:100,0.05:move:120:100,0.1:keydown:Space,0.15:up,0.25:keyup:Space',
    });
    expect(r.gameplayStart).toBe(false);
    const listing = JSON.parse(await readFile(join(dir, 'kadrum.json'), 'utf8'));
    expect(listing.screenshots).toEqual(r.files);
    const colors = await Promise.all(r.files.map(async (file) => Array.from(decodePng(await readFile(join(dir, file))).rgba.slice(0, 3))));
    expect(colors).toEqual([[0, 255, 0], [0, 0, 0], [120, 255, 0]]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('rejects invalid input times, event names and offscreen coordinates before opening a game', async () => {
  for (const input of ['1:up,0:down:1:2', '1:swipe', '0:click:1280:0', '0:press', ':up']) {
    await expect(shots('.', { input })).rejects.toThrow(/--input/);
  }
});

it('rejects invalid touch sequences before opening a game', async () => {
  await expect(shots('.', { input: '0:touchstart:1:20:80' })).rejects.toThrow(/--touch/);
  for (const input of [
    '0:touchstart::20:80', '0:touchstart:1.5:20:80', '0:touchstart:1:390:80', '0:touchmove:1:20:80',
    '0:touchstart:1:20:80,1:touchstart:1:30:80', '0:touchstart:1:20:80,1:touchend:1,2:touchend:1',
    '0:touchstart:1:20:80,1:touchend:1:20:80',
  ]) {
    await expect(shots('.', { output: 'previews', viewport: '390x844', touch: true, input })).rejects.toThrow(/--input/);
  }
});
