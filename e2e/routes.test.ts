import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { decodePng, routes } from '../packages/cli/dist/index.js';

const folders: string[] = [];
afterEach(async () => {
  for (const dir of folders.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function game(source: string) {
  const dir = await mkdtemp(join(tmpdir(), 'kadrum-route-'));
  folders.push(dir);
  const root = join(dir, 'game'), output = join(dir, 'proof'), script = join(dir, 'route.json');
  await cp(fileURLToPath(new URL('../examples/canvas-game', import.meta.url)), root, { recursive: true });
  await writeFile(join(root, 'index.html'), `<!doctype html><style>body{margin:0;touch-action:none}</style><body><script type="module">
    import { kadrum } from './kadrum.min.js';
    const k = kadrum();
    addEventListener('pointerdown', () => k.gameplayStart(), { once: true });
    ${source}
    k.ready();
  </script>`);
  return { root, output, script };
}

it('separates stepped touch captures from performance and compares local images without clipping their edges', async () => {
  const { root, output, script } = await game(`
    document.body.style.background = 'red';
    onpointerdown = e => { if (e.clientX === 30) document.body.style.background = 'lime'; };
    onpointerup = () => document.body.style.background = 'red';
  `);
  const manifest = await readFile(join(root, 'kadrum.json'), 'utf8');
  const route = {
    mode: 'simulated', devices: [{ name: 'portrait', viewport: '160x240', touch: true }],
    segments: [
      { name: 'Catch', region: 'Dock', durationMs: 120, input: '0:touchstart:1:30:110' },
      { name: 'Hold', region: 'Pier', durationMs: 150, phases: [{ name: 'Held', atMs: 80 }] },
      { name: 'Return', region: 'Dock', durationMs: 180, input: '0:touchend:1', phases: [{ name: 'Free', atMs: 80 }], limits: { frameP95Ms: 20 } },
    ],
  };
  await writeFile(script, JSON.stringify(route));
  const first = await routes(root, script, output, 5000);
  expect(first.ok).toBe(false);
  const run = first.runs[0]!;
  expect(run).toMatchObject({ backend: 'simulated', readyMs: null, firstInputMs: null });
  expect(run.segments[2]).toMatchObject({
    revisitOf: 'Catch', frameMs: null, support: { frameP95Ms: false }, failures: ['frameP95Ms: unavailable (limit 20)'],
  });
  const [held, free] = run.phases;
  const comparison = { reference: `proof/${held!.file}`, images: [`proof/${free!.file}`], phase: 'Held' };
  await writeFile(script, JSON.stringify({ ...route, comparisons: [comparison, comparison] }));
  const second = await routes(root, script, output, 5000);
  expect(JSON.parse(await readFile(join(output, 'report.json'), 'utf8'))).toEqual(second);
  const [a, b] = await Promise.all(second.files.filter(f => f.includes('comparison-')).map(f => readFile(f)));
  expect(a!.equals(b!)).toBe(true);
  const { width, rgba } = decodePng(a!);
  // Count original solid rows and columns: each panel must contain all 160x240 pixels.
  let green = 0, red = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i] === 255 && !rgba[i+1] && !rgba[i+2]) red++;
    if (!rgba[i] && rgba[i+1] === 255 && !rgba[i+2]) green++;
  }
  expect(width).toBeGreaterThan(3 * 160);
  expect([green, red]).toEqual([2 * 160 * 240, 160 * 240]);
  expect(await readFile(join(root, 'kadrum.json'), 'utf8')).toBe(manifest);
});

it('counts submissions, instances, texture levels, buffer replacement and deletion in real WebGL', async () => {
  const { root, output, script } = await game(`
    const gl = document.createElement('canvas').getContext('webgl2');
    const program = gl.createProgram();
    function shader(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    shader(gl.VERTEX_SHADER, 'void main() { gl_Position=vec4(0.,0.,0.,1.); }');
    shader(gl.FRAGMENT_SHADER, 'void main() { gl_FragColor=vec4(1.); }');
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, 8, gl.STATIC_DRAW);
    gl.bufferData(gl.ARRAY_BUFFER, 16, gl.STATIC_DRAW);
    const temp = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, temp);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 8, 8);
    gl.deleteTexture(temp);
    gl.deleteTexture(temp);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 2, gl.RGBA8, 4, 4);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.generateMipmap(gl.TEXTURE_2D);
    const draw = gl.drawArrays.bind(gl);
    function frame() {
      draw(gl.POINTS, 0, 4);
      draw(gl.TRIANGLES, 0, 3);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 3);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  `);
  await writeFile(script, JSON.stringify({
    devices: [{ name: 'desktop', viewport: '180x120' }], limits: { drawCalls: 3, triangles: 7 },
    segments: [
      { name: 'Walk', region: 'Street', durationMs: 500 },
      { name: 'Turn', region: 'Corner', durationMs: 500, input: '0:press:ArrowRight', limits: { triangles: 6 } },
    ],
  }));
  const result = await routes(root, script, output, 5000);
  const run = result.runs[0]!;
  expect(result.ok).toBe(false);
  expect(run.readyMs).toBeGreaterThanOrEqual(0);
  expect(run.firstInputMs).toBeGreaterThanOrEqual(0);
  expect(run.segments[0]).toMatchObject({
    drawCalls: { max: 3 }, triangles: { max: 7 }, liveTextures: 2, estimatedGpuBytes: 16 + 80 + 20,
    support: { estimatedGpuBytes: true, drawCalls: true }, failures: [],
  });
  expect(run.segments[1]!.failures).toEqual(['triangles: 7 > 6']);
});

it('keeps real frame timing but not invented WebGL measurements for a canvas-only route', async () => {
  const { root, output, script } = await game(`
    const canvas = document.body.appendChild(document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    function frame() { ctx.fillRect(0,0,8,8); requestAnimationFrame(frame); }
    requestAnimationFrame(frame);
  `);
  await writeFile(script, JSON.stringify({
    devices: [{ name: 'wide', viewport: '240x120' }],
    segments: [{ name: 'Idle', region: 'Room', durationMs: 500, limits: { estimatedGpuBytes: 5000 } }],
  }));
  const result = await routes(root, script, output, 5000);
  expect(result.ok).toBe(false);
  const run = result.runs[0]!;
  expect(run.backend).toBe('no-webgl');
  expect(run.segments[0]).toMatchObject({
    support: { frameP95Ms: true, liveTextures: false, triangles: false, estimatedGpuBytes: false },
    drawCalls: null, liveTextures: null, triangles: null, estimatedGpuBytes: null,
    failures: ['estimatedGpuBytes: unavailable (limit 5000)'],
  });
});
