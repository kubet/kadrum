import type { Limits } from './route-script.js';

// Runs in the game frame before the application can cache bound methods. Count
// submissions across passes and contexts, not calls to the animation callback.
export const meter = `(() => {
  if (window === top || window.parent !== top) return;
  const trace = globalThis.__kadrumTrace = { frames: [], firstInputMs: null, renderer: null };
  function input(e) {
    if (e.isTrusted && trace.firstInputMs === null) trace.firstInputMs = Math.max(0, performance.now() - e.timeStamp);
  }
  addEventListener('pointerdown', input, true);
  addEventListener('keydown', input, true);

  let draws = 0, triangles = 0, textures = 0, bytes = 0;
  let webgl = false, lost = false, known = true;
  const contexts = new WeakSet(), extensions = new WeakSet();
  const objects = new WeakMap();
  function wrap(target, name, after) {
    const method = target?.[name];
    if (!method) return;
    target[name] = function () {
      const result = Reflect.apply(method, this, arguments);
      after(this, arguments, result);
      return result;
    };
  }
  function context(canvas, args, gl) {
    if (!gl || !gl.drawArrays || contexts.has(gl)) return;
    contexts.add(gl);
    webgl = true;
    canvas.addEventListener('webglcontextlost', () => { lost = true; });
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) trace.renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  }
  wrap(HTMLCanvasElement.prototype, 'getContext', context);
  wrap(globalThis.OffscreenCanvas?.prototype, 'getContext', context);
  function submitted(mode, count, instances = 1) {
    draws++;
    if (mode === 4) triangles += Math.floor(count / 3) * instances;
    if (mode === 5 || mode === 6) triangles += Math.max(count - 2, 0) * instances;
  }
  function instancing(target, suffix) {
    wrap(target, 'drawArraysInstanced' + suffix, (_, a) => submitted(a[0], a[2], a[3]));
    wrap(target, 'drawElementsInstanced' + suffix, (_, a) => submitted(a[0], a[1], a[4]));
  }
  function extension(_, args, ext) {
    if (!ext || extensions.has(ext)) return;
    extensions.add(ext);
    instancing(ext, 'ANGLE');
    // Multi-draw is one call, but can submit several independent strips.
    for (const kind of ['Arrays', 'Elements']) {
      const c = kind === 'Arrays' ? 3 : 1, n = kind === 'Arrays' ? 5 : 6;
      for (const instanced of [false, true]) {
        wrap(ext, 'multiDraw' + kind + (instanced ? 'Instanced' : '') + 'WEBGL', (_, a) => {
          const count = a[instanced ? n + 2 : n];
          for (let i = 0; i < count; i++) submitted(a[0], a[c][a[c+1] + i], instanced ? a[n][a[n+1] + i] : 1);
          draws += 1 - count;
        });
      }
    }
  }

  // Logical allocations, not driver residency. Query bindings only on allocation,
  // never per draw. Weak keys don't keep a discarded resource alive.
  function allocate(object, key, size) {
    if (!object || !Number.isFinite(size) || size < 0) { known = false; return; }
    let sizes = objects.get(object);
    if (!sizes) objects.set(object, sizes = new Map());
    bytes += size - (sizes.get(key) ?? 0);
    sizes.set(key, size);
  }
  function release(gl, a) {
    const sizes = objects.get(a[0]);
    if (!sizes) return;
    if (sizes.has('texture')) textures--;
    for (const size of sizes.values()) bytes -= size;
    objects.delete(a[0]);
  }
  const bpp = new Map();
  for (const [size, formats] of [
    [1, 'R8 R8_SNORM R8I R8UI STENCIL_INDEX8'],
    [2, 'R16F R16I R16UI RG8 RG8_SNORM RG8I RG8UI RGB565 RGBA4 RGB5_A1 DEPTH_COMPONENT16'],
    [3, 'RGB8 RGB8_SNORM RGB8I RGB8UI SRGB8 DEPTH_COMPONENT24'],
    [4, 'RG16F RG16I RG16UI R32F R32I R32UI RGBA8 RGBA8_SNORM RGBA8I RGBA8UI SRGB8_ALPHA8 RGB10_A2 RGB10_A2UI R11F_G11F_B10F RGB9_E5 DEPTH_COMPONENT32F DEPTH24_STENCIL8 DEPTH_STENCIL'],
    [6, 'RGB16F RGB16I RGB16UI'], [8, 'RG32F RG32I RG32UI RGBA16F RGBA16I RGBA16UI DEPTH32F_STENCIL8'],
    [12, 'RGB32F RGB32I RGB32UI'], [16, 'RGBA32F RGBA32I RGBA32UI']
  ]) {
    const gl = globalThis.WebGL2RenderingContext ?? globalThis.WebGLRenderingContext;
    for (const format of formats.split(' ')) if (gl?.[format]) bpp.set(gl[format], size);
  }
  function pixelSize(gl, format, type) {
    if (bpp.has(format)) return bpp.get(format);
    if (type === gl.UNSIGNED_SHORT_4_4_4_4 || type === gl.UNSIGNED_SHORT_5_5_5_1 || type === gl.UNSIGNED_SHORT_5_6_5) return 2;
    const channels = format === gl.RGBA ? 4 : format === gl.RGB ? 3 : format === gl.LUMINANCE_ALPHA ? 2 :
      format === gl.ALPHA || format === gl.LUMINANCE ? 1 : NaN;
    return channels * (type === gl.UNSIGNED_BYTE ? 1 : type === gl.FLOAT ? 4 : type === 0x8d61 || type === gl.HALF_FLOAT ? 2 : NaN);
  }
  function texture(gl, target) {
    const binding = target === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D : target === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D :
      target === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_CUBE_MAP;
    return gl.getParameter(binding);
  }
  function storage(gl, a, immutable, volume) {
    const [target, level, format] = a;
    const object = texture(gl, target), source = a.length === 6 && !volume ? a[5] : null;
    let w = source ? source.videoWidth || source.naturalWidth || source.width : a[3];
    let h = source ? source.videoHeight || source.naturalHeight || source.height : a[4];
    let depth = volume ? a[5] : 1;
    const size = pixelSize(gl, format, immutable ? null : a[source ? 4 : volume ? 8 : 7]);
    const faces = target === gl.TEXTURE_CUBE_MAP ? 6 : 1;
    if (!immutable && level === 0 && object) {
      bases.set(object, { target, w, h, depth, size });
    }
    for (let i = 0; i < (immutable ? level : 1); i++) {
      allocate(object, target + ':' + (immutable ? i : level), w * h * depth * size * faces);
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      if (target === gl.TEXTURE_3D) depth = Math.max(1, depth >> 1);
    }
  }
  const bases = new WeakMap();
  function mipmaps(gl, a) {
    const object = texture(gl, a[0]);
    const base = bases.get(object);
    if (!base) return; // immutable storage already includes its mip chain
    let { w, h, depth, size } = base;
    const cube = a[0] === gl.TEXTURE_CUBE_MAP, volume = a[0] === gl.TEXTURE_3D;
    for (let i = 1; w > 1 || h > 1 || (volume && depth > 1); i++) {
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      if (volume) depth = Math.max(1, depth >> 1);
      for (let f = 0; f < (cube ? 6 : 1); f++) {
        const target = cube ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + f : a[0];
        allocate(object, target + ':' + i, w * h * depth * size);
      }
    }
  }
  for (const gl of [globalThis.WebGLRenderingContext?.prototype, globalThis.WebGL2RenderingContext?.prototype]) {
    if (!gl) continue;
    wrap(gl, 'drawArrays', (_, a) => submitted(a[0], a[2]));
    wrap(gl, 'drawElements', (_, a) => submitted(a[0], a[1]));
    wrap(gl, 'drawRangeElements', (_, a) => submitted(a[0], a[3]));
    wrap(gl, 'getExtension', extension);
    instancing(gl, '');
    wrap(gl, 'createTexture', (_, a, object) => { if (object) { textures++; allocate(object, 'texture', 0); } });
    for (const name of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) wrap(gl, name, release);
    for (const kind of ['2D', '3D']) {
      wrap(gl, 'texImage' + kind, (gl, a) => storage(gl, a, false, kind === '3D'));
      wrap(gl, 'texStorage' + kind, (gl, a) => storage(gl, a, true, kind === '3D'));
      wrap(gl, 'compressedTexImage' + kind, () => { known = false; });
    }
    wrap(gl, 'copyTexImage2D', () => { known = false; });
    wrap(gl, 'generateMipmap', mipmaps);
    wrap(gl, 'bufferData', (gl, a) => {
      const target = a[0];
      const binding = target === gl.ARRAY_BUFFER ? gl.ARRAY_BUFFER_BINDING : target === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING :
        target === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : target === gl.TRANSFORM_FEEDBACK_BUFFER ? gl.TRANSFORM_FEEDBACK_BUFFER_BINDING :
        target === gl.PIXEL_PACK_BUFFER ? gl.PIXEL_PACK_BUFFER_BINDING : target === gl.PIXEL_UNPACK_BUFFER ? gl.PIXEL_UNPACK_BUFFER_BINDING : target;
      allocate(gl.getParameter(binding), 0, gl.getBufferParameter(target, gl.BUFFER_SIZE));
    });
    for (const multi of [0, 1]) {
      wrap(gl, multi ? 'renderbufferStorageMultisample' : 'renderbufferStorage', (gl, a) => {
        const samples = multi ? Math.max(1, a[1]) : 1;
        allocate(gl.getParameter(gl.RENDERBUFFER_BINDING), 0, samples * bpp.get(a[1+multi]) * a[2+multi] * a[3+multi]);
      });
    }
  }
  function sample(t) {
    const active = webgl && !lost;
    trace.frames.push({ at: performance.timeOrigin + t, draws, triangles, webgl: active,
      textures: active ? textures : null, bytes: active && known ? bytes : null,
      heap: performance.memory?.usedJSHeapSize ?? null });
    draws = triangles = 0;
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
})();`;

interface Frame {
  at: number;
  draws: number;
  triangles: number;
  webgl: boolean;
  textures: number | null;
  bytes: number | null;
  heap: number | null;
}

export interface Trace {
  readyMs: number | null;
  firstInputMs: number | null;
  renderer: string | null;
  from: number;
  frames: Frame[];
}

export function distribution(values: number[]) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const rank = (p: number) => Number(values[Math.ceil(values.length * p) - 1]!.toFixed(2));
  return { p50: rank(0.5), p95: rank(0.95), max: rank(1) };
}

/** Assign each complete interval to its ending segment. A boundary hitch must not disappear. */
export function routeStats(trace: Trace | null, fromMs: number, durationMs: number, limits: Limits) {
  const times: number[] = [], draws: number[] = [], triangles: number[] = [];
  let liveTextures = 0, jsHeapBytes = 0, estimatedGpuBytes = 0;
  let webgl = true, heap = true, gpu = true;
  if (trace) {
    const { frames, from } = trace;
    for (let i = 1; i < frames.length; i++) {
      const previous = frames[i-1]!.at, frame = frames[i]!;
      if (frame.at > from + fromMs + durationMs) break;
      if (previous < from || frame.at <= from + fromMs) continue;
      times.push(frame.at - previous);
      draws.push(frame.draws);
      triangles.push(frame.triangles);
      webgl &&= frame.webgl;
      if (frame.textures !== null) liveTextures = Math.max(liveTextures, frame.textures);
      if (frame.heap === null) heap = false;
      else jsHeapBytes = Math.max(jsHeapBytes, frame.heap);
      if (frame.bytes === null) gpu = false;
      else estimatedGpuBytes = Math.max(estimatedGpuBytes, frame.bytes);
    }
  }
  const frameMs = distribution(times);
  const stats = {
    intervals: times.length, frameMs, over33ms: times.length ? times.filter(ms => ms > 33).length : null,
    drawCalls: webgl ? distribution(draws) : null, triangles: webgl ? distribution(triangles) : null,
    liveTextures: webgl && times.length ? liveTextures : null,
    jsHeapBytes: heap && times.length ? jsHeapBytes : null,
    estimatedGpuBytes: gpu && times.length ? estimatedGpuBytes : null,
  };
  const actual = {
    readyMs: trace?.readyMs, firstInputMs: trace?.firstInputMs,
    frameP50Ms: frameMs?.p50, frameP95Ms: frameMs?.p95, frameMaxMs: frameMs?.max,
    over33ms: stats.over33ms, drawCalls: stats.drawCalls?.max, triangles: stats.triangles?.max,
    liveTextures: stats.liveTextures, jsHeapBytes: stats.jsHeapBytes, estimatedGpuBytes: stats.estimatedGpuBytes,
  };
  const support = Object.fromEntries(Object.entries(actual).map(([name, value]) => [name, value != null]));
  const failures: string[] = [];
  for (const [key, limit] of Object.entries(limits)) {
    const value = actual[key as keyof Limits];
    if (value == null) failures.push(`${key}: unavailable (limit ${limit})`);
    else if (value > limit) failures.push(`${key}: ${value} > ${limit}`);
  }
  return { ...stats, support, limits, failures };
}
