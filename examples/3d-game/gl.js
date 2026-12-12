// WebGL2 renderer: flat-shaded low-poly meshes, a gradient sky that is also the distance-fog colour, soft point
// particles. Everything is drawn relative to the camera, so positions stay precise however far the glider flies.
import { CHUNKS, MAX_VERTS, RING_R } from './world.js';

const NEAR = 0.3;
const FAR = 800;

const linear = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2);
const SUN = [-0.45, 0.6, -0.66];
const SUN_COLOR = linear(0xfff0dc).map((c) => c * 1.2);
const SKY_LIGHT = linear(0xa9c1e6).map((c) => c * 0.95);
const GROUND_LIGHT = linear(0xd9b48c).map((c) => c * 0.8);
const ZENITH = linear(0x3f74c4);
const MIDSKY = linear(0x9cc4e8);
const HORIZON = linear(0xf6d6b0);
const HALO = linear(0xffd9a6);
const FOG = 1 / (215 * 215);

/** Right wingtip of the glider model; the trail starts at both tips. */
export const WINGTIP = [1.05, 0.24, 0.95];

const SKY = `
uniform vec3 uSun, uZenith, uMidSky, uHorizon, uHalo;
vec3 skyBase(vec3 d) {
  vec3 c = mix(uHorizon, uMidSky, smoothstep(0.0, 0.22, d.y));
  c = mix(c, uZenith, smoothstep(0.15, 0.8, d.y));
  return c + uHalo * 0.3 * pow(max(dot(d, uSun), 0.0), 6.0);
}`;

const LIT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;
uniform mat4 uViewProj;
uniform mat3 uRot;
uniform vec3 uOffset;
out vec3 vPos;
out vec3 vCol;
void main() {
  vPos = uRot * aPos + uOffset;
  vCol = aCol.rgb;
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;

// Face normals come from screen-space derivatives: flat shading without storing normals.
const LIT_FS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vCol;
uniform vec3 uSunColor, uSkyLight, uGroundLight;
uniform float uFog, uGlow;
${SKY}
out vec4 outColor;
void main() {
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  vec3 albedo = pow(vCol, vec3(2.2));
  vec3 light = uSunColor * max(dot(n, uSun), 0.0) + mix(uGroundLight, uSkyLight, 0.5 + 0.5 * n.y);
  vec3 c = albedo * mix(light, vec3(1.5), uGlow);
  float d = length(vPos);
  c = mix(c, skyBase(vPos / d), 1.0 - exp(-d * d * uFog));
  outColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

const SKY_VS = `#version 300 es
uniform vec3 uRight, uUp, uFwd;
out vec3 vDir;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vDir = p.x * uRight + p.y * uUp + uFwd;
  gl_Position = vec4(p, 1.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec3 vDir;
${SKY}
out vec4 outColor;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyBase(d) + uHalo * 4.0 * smoothstep(0.9988, 0.9993, dot(d, uSun));
  outColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

const POINT_VS = `#version 300 es
layout(location = 0) in vec4 aPos;
layout(location = 1) in vec4 aCol;
uniform mat4 uViewProj;
uniform float uScale, uMaxSize;
out vec4 vCol;
void main() {
  gl_Position = uViewProj * vec4(aPos.xyz, 1.0);
  gl_PointSize = clamp(aPos.w * uScale / max(gl_Position.w, 0.01), 1.0, uMaxSize);
  vCol = vec4(aCol.rgb, aCol.a * smoothstep(1.5, 5.0, gl_Position.w)); // no blobs right in front of the lens
}`;

const POINT_FS = `#version 300 es
precision mediump float;
in vec4 vCol;
out vec4 outColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  outColor = vec4(vCol.rgb, vCol.a * (1.0 - r));
}`;

/** Rotation yaw (about y), then pitch (about x), then roll (about z), column-major into `out`. */
export function orient(out, yaw, pitch, roll) {
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch), cc = Math.cos(roll), sc = Math.sin(roll);
  out[0] = ca * cc + sa * sb * sc;
  out[1] = cb * sc;
  out[2] = -sa * cc + ca * sb * sc;
  out[3] = -ca * sc + sa * sb * cc;
  out[4] = cb * cc;
  out[5] = sa * sc + ca * sb * cc;
  out[6] = sa * cb;
  out[7] = -sb;
  out[8] = ca * cb;
  return out;
}

// ---- Static meshes: [x, y, z, colour] per vertex ----

function gliderMesh() {
  const N = [0, 0, -1.35], T = [0, 0.07, 0.95], K = [0, -0.3, 0.7];
  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const out = [];
  const tri = (col, ...ps) => ps.forEach((p) => out.push(...p, col));
  for (const side of [-1, 1]) {
    const tip = [WINGTIP[0] * side, WINGTIP[1], WINGTIP[2]], a = lerp(N, tip, 0.72), b = lerp(T, tip, 0.72);
    tri(0xf7f4ec, N, T, b);
    tri(0xefebe2, N, b, a);
    tri(0xf06a3c, a, b, tip);
  }
  tri(0xd8d2c4, N, K, T);
  return out;
}

function ringMesh() {
  const out = [], M = 14, S = 5, r = 0.3;
  const at = (i, j) => {
    const a = (i / M) * Math.PI * 2, b = (j / S) * Math.PI * 2, R = RING_R + r * Math.cos(b);
    return [R * Math.cos(a), R * Math.sin(a), r * Math.sin(b)];
  };
  for (let i = 0; i < M; i++) {
    const col = i % 2 ? 0xffc93c : 0xffe07a;
    for (let j = 0; j < S; j++) {
      const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      for (const v of [p[0], p[1], p[2], p[0], p[2], p[3]]) out.push(...v, col);
    }
  }
  return out;
}

export function createRenderer(gl, maxParticles) {
  const viewProj = new Float32Array(16);
  const identity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const spin = new Float32Array(9);
  const chunkVao = [], chunkBuf = [];
  let lit, sky, points, glider, ring, particleVao, particleBuf, skyVao, maxPoint = 64, pointScale = 1;
  let rx = 0, ry = 0, rz = 0, ux = 0, uy = 0, uz = 0, fx = 0, fy = 0, fz = 0, tanY = 1, aspect = 1;

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function program(vs, fs, names) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = { program: p };
    for (const name of names) u[name] = gl.getUniformLocation(p, name);
    return u;
  }

  // Position (3 x float32) + colour (4 x unorm8), 16 bytes.
  function vertexArray(buffer) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 12);
    gl.bindVertexArray(null);
    return vao;
  }

  function staticMesh(list) {
    const count = list.length / 4, data = new ArrayBuffer(count * 16), f = new Float32Array(data), b = new Uint8Array(data);
    for (let i = 0; i < count; i++) {
      f.set(list.slice(i * 4, i * 4 + 3), i * 4);
      const c = list[i * 4 + 3];
      b.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 16 + 12);
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { vao: vertexArray(buf), count };
  }

  function sharedSky(u) {
    gl.useProgram(u.program);
    gl.uniform3fv(u.uSun, new Float32Array(SUN.map((v) => v / Math.hypot(...SUN))));
    gl.uniform3fv(u.uZenith, ZENITH);
    gl.uniform3fv(u.uMidSky, MIDSKY);
    gl.uniform3fv(u.uHorizon, HORIZON);
    gl.uniform3fv(u.uHalo, HALO);
  }

  /** Creates every GPU object. Called at start and again after a lost context is restored. */
  function init() {
    const skyNames = ['uSun', 'uZenith', 'uMidSky', 'uHorizon', 'uHalo'];
    lit = program(LIT_VS, LIT_FS, ['uViewProj', 'uRot', 'uOffset', 'uSunColor', 'uSkyLight', 'uGroundLight', 'uFog', 'uGlow', ...skyNames]);
    sky = program(SKY_VS, SKY_FS, ['uRight', 'uUp', 'uFwd', ...skyNames]);
    points = program(POINT_VS, POINT_FS, ['uViewProj', 'uScale', 'uMaxSize']);
    sharedSky(lit);
    gl.uniform3fv(lit.uSunColor, SUN_COLOR);
    gl.uniform3fv(lit.uSkyLight, SKY_LIGHT);
    gl.uniform3fv(lit.uGroundLight, GROUND_LIGHT);
    gl.uniform1f(lit.uFog, FOG);
    sharedSky(sky);
    maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];

    chunkVao.length = chunkBuf.length = 0;
    for (let i = 0; i < CHUNKS; i++) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, MAX_VERTS * 16, gl.DYNAMIC_DRAW);
      chunkBuf.push(buf);
      chunkVao.push(vertexArray(buf));
    }
    glider = staticMesh(gliderMesh());
    ring = staticMesh(ringMesh());

    particleBuf = gl.createBuffer();
    particleVao = gl.createVertexArray();
    gl.bindVertexArray(particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, maxParticles * 32, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
    skyVao = gl.createVertexArray();

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  function upload(slot, c) {
    gl.bindBuffer(gl.ARRAY_BUFFER, chunkBuf[slot]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, c.u8, 0, c.count * 16);
  }

  // View-projection for a camera at the origin looking along (fx, fy, fz), rolled by `roll`.
  function camera(cam, width, height) {
    const fl = Math.hypot(cam.fx, cam.fy, cam.fz);
    fx = cam.fx / fl;
    fy = cam.fy / fl;
    fz = cam.fz / fl;
    const hl = Math.hypot(fx, fz);
    const r0x = -fz / hl, r0z = fx / hl;
    const u0x = -r0z * fy, u0y = r0z * fx - r0x * fz, u0z = r0x * fy;
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    rx = r0x * cr + u0x * sr;
    ry = u0y * sr;
    rz = r0z * cr + u0z * sr;
    ux = u0x * cr - r0x * sr;
    uy = u0y * cr;
    uz = u0z * cr - r0z * sr;
    tanY = Math.tan(cam.fov / 2);
    aspect = width / height;
    const f1 = 1 / tanY, sx = f1 / aspect, a = (FAR + NEAR) / (NEAR - FAR), b = (2 * FAR * NEAR) / (NEAR - FAR);
    const m = viewProj;
    m[0] = rx * sx; m[4] = ry * sx; m[8] = rz * sx; m[12] = 0;
    m[1] = ux * f1; m[5] = uy * f1; m[9] = uz * f1; m[13] = 0;
    m[2] = -fx * a; m[6] = -fy * a; m[10] = -fz * a; m[14] = b;
    m[3] = fx; m[7] = fy; m[11] = fz; m[15] = 0;
    pointScale = height * 0.5 * f1;
  }

  /** Draws one frame. `scene` is owned by the game and only read here. */
  function draw(sc) {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, cam = sc.cam;
    camera(cam, w, h);
    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(lit.program);
    gl.uniformMatrix4fv(lit.uViewProj, false, viewProj);
    gl.uniformMatrix3fv(lit.uRot, false, identity);
    gl.uniform1f(lit.uGlow, 0);
    for (let i = 0; i < CHUNKS; i++) {
      const c = sc.chunks[i];
      if (!c.count) continue;
      gl.uniform3f(lit.uOffset, -cam.x, -cam.y, cam.s - c.s0);
      gl.bindVertexArray(chunkVao[i]);
      gl.drawArrays(gl.TRIANGLES, 0, c.count);
    }

    orient(spin, 0, 0, sc.time * 1.4);
    gl.uniformMatrix3fv(lit.uRot, false, spin);
    gl.uniform1f(lit.uGlow, 0.4 + 0.12 * Math.sin(sc.time * 7));
    gl.bindVertexArray(ring.vao);
    for (let i = 0; i < CHUNKS; i++) {
      const c = sc.chunks[i];
      for (let r = 0; r < c.nr; r++) {
        const o = r * 3;
        if (c.alive[r] === 0) continue; // collected
        gl.uniform3f(lit.uOffset, c.rings[o] - cam.x, c.rings[o + 1] - cam.y, cam.s - c.rings[o + 2]);
        gl.drawArrays(gl.TRIANGLES, 0, ring.count);
      }
    }

    if (sc.gliderVisible) {
      const g = sc.glider;
      gl.uniformMatrix3fv(lit.uRot, false, sc.gliderRot);
      gl.uniform1f(lit.uGlow, 0.12);
      gl.uniform3f(lit.uOffset, g.x - cam.x, g.y - cam.y, cam.s - g.s);
      gl.bindVertexArray(glider.vao);
      gl.drawArrays(gl.TRIANGLES, 0, glider.count);
    }

    // Sky last, only where nothing was drawn: it sits on the far plane.
    gl.depthMask(false);
    gl.useProgram(sky.program);
    gl.uniform3f(sky.uRight, rx * tanY * aspect, ry * tanY * aspect, rz * tanY * aspect);
    gl.uniform3f(sky.uUp, ux * tanY, uy * tanY, uz * tanY);
    gl.uniform3f(sky.uFwd, fx, fy, fz);
    gl.bindVertexArray(skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (sc.particleCount) {
      gl.enable(gl.BLEND);
      gl.useProgram(points.program);
      gl.uniformMatrix4fv(points.uViewProj, false, viewProj);
      gl.uniform1f(points.uScale, pointScale);
      gl.uniform1f(points.uMaxSize, maxPoint);
      gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sc.particles, 0, sc.particleCount * 8);
      gl.bindVertexArray(particleVao);
      gl.drawArrays(gl.POINTS, 0, sc.particleCount);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }

  return { init, upload, draw };
}
