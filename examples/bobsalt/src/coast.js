import * as T from 'three';

const { sin, cos, sqrt, PI } = Math;
const turn = PI * 2;

// One sheet of brushwork. All the stamps, including shadows, share the same
// gutters and mip chain. Canvas coordinates here run from 0 to 256 per stamp.
function paint(rand) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  const tiles = {};
  function tile(name, x, y, w = 1, h = 1) {
    c.restore();
    c.save();
    c.translate(x * 256 + 5, y * 256 + 5);
    c.scale(w - 10 / 256, h - 10 / 256);
    c.beginPath();
    c.rect(0, 0, 256, 256);
    c.clip();
    tiles[name] = [(256 * x + 6) / 1024, 1 - (256 * y + 6) / 1024,
      (256 * w - 12) / 1024, (12 - 256 * h) / 1024];
  }
  function dab(ink, x, y, w, h, angle = 0) {
    c.fillStyle = ink;
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, turn);
    c.fill();
  }
  function wash(ink, x, y, r) {
    const bloom = c.createRadialGradient(x, y, 0, x, y, r);
    bloom.addColorStop(0, ink);
    bloom.addColorStop(1, ink.slice(0, 7) + '00');
    c.fillStyle = bloom;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function fade(...inks) {
    const g = c.createLinearGradient(0, 0, 0, 256);
    inks.forEach((v, i) => g.addColorStop(i / (inks.length - 1), v));
    return g;
  }
  function stroke(ink, w, x, y, u, v, a, b) {
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(u, v, a, b);
    c.lineWidth = w;
    c.strokeStyle = ink;
    c.stroke();
  }

  tile('bark', 0, 0, 2, 2);
  c.fillStyle = fade('#726754', '#948062', '#887452', '#5a6950', '#334a41');
  c.fillRect(0, 0, 256, 256);
  // Lay broken strokes of ochre down the ridges of the grey bark.
  for (let i = 0; i < 250; i++) {
    const x = rand() * 256, y = rand() * 290 - 55, len = 8 + rand() * 134;
    const drift = rand() * 6 - 3, w = .4 + rand() ** 3 * 6;
    stroke(i % 4 ? '#28283352' : '#f1bf7460', w, x, y, x + drift, y + len * .6, x - 1, y + len);
    stroke('#ffe4a459', .6, x - w / 2, y + 8, x + drift, y + len * .6, x - 1, y + len * .8);
  }
  for (let i = 0; i < 55; i++) {
    const x = rand() * 256, y = rand() * 256;
    for (let j = 0; j < 11; j++) dab(j % 4 ? '#b5c49055' : '#cbe3908c', x + rand() * 9, y + rand() * 4, rand() * 2, rand() * .8);
  }

  function leaves(palette) {
    dab(fade(palette[4], palette[2], palette[0]), 128, 132, 98, 82);
    for (let i = 0; i < 100; i++) {
      const a = rand() * turn, d = sqrt(rand());
      const x = 128 + cos(a) * d * 102, y = 124 + sin(a) * d * 94;
      const r = 6 + rand() * 15, key = Math.floor((225 - y) / 58 + rand() * .7);
      dab(palette[key], x, y, r, r * 1.14, a);
      // Small sprays on the sunny rim. Paint the underside first.
      for (let k = 0; k < 15; k++) {
        const u = rand() * 2 - 1, v = u * u * .58 - rand() * .85;
        const ink = palette[Math.min(5, key + (rand() - v > .93 ? 1 : 0))];
        dab(ink, x + u * r, y + r * (v - .66), 1.4 + rand() * 3.6, 1 + rand() * 3, u);
      }
    }
  }
  tile('crown', 2, 0, 2, 1);
  leaves(['#154c48', '#1d6452', '#368357', '#5ca34d', '#94c959', '#d2e880']);
  tile('bush', 2, 1);
  leaves(['#13594d', '#2a7b49', '#4b9e46', '#8dc945', '#bfdf58', '#e3ef83']);

  tile('moss', 3, 1);
  // A scalloped curtain of hanging lichen, broken up into crooked tassels.
  for (let i = 0; i < 14; i++) {
    const x = 27 + i * 15, len = (48 + rand() * 165) * (1 - .34 * Math.abs(x - 128) / 104);
    for (let j = 0; j < 7; j++) {
      const u = x + rand() * 20 - 10, bottom = len * (.62 + rand() * .43);
      const ink = ['#295752', '#457668', '#65927a', '#a8bd87', '#d3dc99'][(i + j) % 5];
      stroke(ink, 1 + rand() * 3.4, u, 8 + rand() * 14, u - 16 + rand() * 30, bottom * .47, x + 8, bottom);
      for (let k = 0; k < 9; k++) dab(ink, u + rand() * 9, rand() * bottom * .88 + 12, rand() * 4, rand() * 7);
    }
  }

  for (const [i, name] of ['grass', 'rush', 'flowers'].entries()) {
    tile(name, i, 2);
    for (let j = 0; j < 85; j++) {
      const foot = 65 + rand() * 126, dx = rand() * 2 - 1;
      const x = foot * .35 + 83 + dx * 96;
      const y = 30 + rand() * 168 + dx * dx * 48;
      const mid = (x + foot * 2) / 3;
      c.fillStyle = ['#166456', '#38874a', '#72b54a', '#acd347', '#cddd62'][j % 5];
      c.beginPath();
      c.moveTo(foot - 9, 254);
      c.quadraticCurveTo(mid - 8, y + 24, x, y);
      c.quadraticCurveTo(mid + 8, y + 26, foot + 9, 254);
      c.fill();
    }
    if (!i) continue;
    for (let j = 0; j < (i === 1 ? 5 : 17); j++) {
      const x = 38 + rand() * 180, y = 27 + rand() * 96;
      stroke('#4e8a43', 3.5, 95 + rand() * 66, 242, x, y + 58, x, y);
      if (i === 1) {
        dab('#713f31', x, y, 5, 20);
        dab('#dd9a53', x - 2, y, 2, 17);
      } else {
        const ink = j % 3 ? '#fffae8' : '#ffa6be';
        for (let a = 0; a < turn; a += turn / 5) dab(ink, x + 6 * cos(a), y + 5 * sin(a), 5, 4, a);
        dab('#ffbd43', x, y, 4, 4);
      }
    }
  }
  tile('meadow', 3, 2);
  c.fillStyle = '#74b749';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 780; i++) dab(i % 2 ? '#0d74502e' : '#f6f98c30', rand() * 256, rand() * 256, rand() * 12, rand() * 6, rand() * turn);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 9, 9);
  tiles.white = [775 / 1024, 505 / 1024, 0, 0];

  tile('shade', 0, 3);
  wash('#14384f8f', 128, 128, 104);
  for (let i = 0; i < 190; i++) {
    const a = rand() * turn, r = sqrt(rand()) * 104;
    wash('#16395f40', 128 + r * cos(a), 128 + r * sin(a), 7 + rand() * 17);
  }
  tile('contact', 1, 3);
  wash('#124754df', 128, 128, 126);
  wash('#083a3fe0', 128, 128, 94);
  tile('reflection', 2, 3);
  for (let i = 0; i < 240; i++) {
    const v = rand(), x = 128 + (rand() - .5) * (80 + v * v * 107);
    c.globalAlpha = (1 - v) * .63;
    dab(i % 6 ? '#145d55' : '#4d935a', x, 6 + v * 243, rand() * 26, 1 + rand() * 5);
    if (i % 7 === 0) dab('#b0fff0', 128 + (rand() - .5) * 186, 6 + v * 240, 7 + rand() * 25, .92);
  }
  tile('pad', 3, 3);
  c.beginPath();
  c.moveTo(124, 128);
  c.arc(128, 128, 116, .14, turn - .15);
  c.closePath();
  c.fillStyle = fade('#bedd53', '#76b144', '#428e46');
  c.fill();
  c.strokeStyle = '#b7df71';
  c.lineWidth = 5;
  c.stroke();
  for (let a = .35; a < turn; a += .74) stroke('#d0e87992', 2.4, 124, 128, 128 + cos(a + .2) * 60, 128 + sin(a + .2) * 60, 128 + cos(a) * 106, 128 + sin(a) * 106);
  c.restore();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, tiles };
}

// A pair of indexed batches per part of the coast. The canopy and bark have
// baked light, so two-sided leaves don't flash as you walk underneath them.
function batch(tiles) {
  const positions = [], uv = [], colors = [], indices = [];
  const tint = new T.Color();
  function point(x, y, z, tile, u, v, light = 1, ink = 0xffffff) {
    const stamp = tiles[tile];
    uv.push(stamp[0] + u * stamp[2], stamp[1] + v * stamp[3]);
    tint.setHex(ink);
    colors.push(tint.r * light, tint.g * light, tint.b * light);
    return positions.push(x, y, z) / 3 - 1;
  }
  function face(a, b, d, e) {
    indices.push(a, b, d, a, d, e);
  }
  // Rectangles are upright at pitch 0, on the ground at pitch PI/2.
  function brush(tile, x, y, z, w, h, yaw, pitch, light = 1, bottom = light) {
    const u = cos(yaw), v = sin(yaw), dx = u * w / 2, dz = v * w / 2;
    const flat = sin(pitch) * h / 2, sy = cos(pitch) * h / 2;
    const sx = v * flat, sz = -u * flat;
    const a = point(x - dx + sx, y + sy, z - dz + sz, tile, 0, 0, light);
    point(x + dx + sx, y + sy, z + dz + sz, tile, 1, 0, light);
    point(x + dx - sx, y - sy, z + dz - sz, tile, 1, 1, bottom);
    point(x - dx - sx, y - sy, z - dz - sz, tile, 0, 1, bottom);
    face(a, a + 1, a + 2, a + 3);
  }
  function add(scene, material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    scene.add(new T.Mesh(g, material));
  }
  return { point, face, brush, add };
}

export function coast(scene, ground, shore, obstacle) {
  let seed = 134167;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const { map, tiles } = paint(rand);
  const solid = new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide, alphaTest: .32, alphaToCoverage: true });
  const soft = new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide, transparent: true, depthWrite: false });
  soft.forceSinglePass = true;
  let wood = batch(tiles), shade = batch(tiles);
  const flat = PI / 2;

  function stampGround(tile, x, z, width) {
    const steps = width < 2 ? 5 : 12;
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
      const u = j / steps, v = i / steps;
      const px = x + (u - .5) * width, pz = z + (v - .5) * width;
      const k = shade.point(px, ground(px, pz) + .018, pz, tile, u, v);
      if (i && j) shade.face(k - steps - 2, k - steps - 1, k, k - 1);
    }
  }
  function tuft(x, y, z, h, kind = 'grass') {
    const a = rand() * turn;
    for (let j = 0; j < 2; j++) wood.brush(kind, x, y + h * .38, z, h * 1.27, h, a + j * flat, j ? .31 : -.23, 1.3, .46);
    if (y > .15) shade.brush('shade', x, y + .016, z, 1.74*h, 1.34*h, a, flat);
  }
  function crown(x, y, z, r, light, bush = false) {
    const yaw = rand() * PI, tile = bush ? 'bush' : 'crown';
    const height = r * (bush ? 1.42 : .94);
    wood.brush(tile, x, y, z, r * 2.3, height, yaw, .32, light, light * .69);
    wood.brush(tile, x, y, z, r * 2.1, height, yaw + flat, -.33, light, light * .58);
    if (!bush) wood.brush(tile, x, y - r * .09, z, r * 2.2, r * 2.2, yaw, flat, light * .58);
  }
  // Tapered logs with flutes at the base. Branches use an upright section
  // across their direction of travel; trunks use horizontal sections.
  function log(path, sides, yaw, flute = 0) {
    const branch = yaw !== undefined;
    const ca = branch ? -sin(yaw) : 1, sa = branch ? cos(yaw) : 0;
    for (let i = 0; i < path.length; i++) {
      const [x, y, z, radius, v, flare = 0] = path[i];
      for (let j = 0; j <= sides; j++) {
        const a = j * turn / sides + flute, groove = j % 2 ? -1 : 1;
        const r = radius * (1 + groove * flare), u = cos(a), w = sin(a);
        const sun = branch ? w : -u * .78 - w * .62;
        const light = (.66 + sun * .32 + groove * (flare * .63 + .06)) * (i ? 1 : .62);
        const k = wood.point(x + r * ca * u, y + (branch ? r * w : 0), z + r * (branch ? sa * u : w),
          'bark', j / sides, v, light, sun < 0 ? 0xb9e8ef : 0xfff2d5);
        if (i && j) wood.face(k - sides - 2, k - sides - 1, k, k - 1);
      }
    }
  }
  function knee(x, y, z, h) {
    const dx = (rand() - .5) * h * .4;
    log([[x,y-.09,z,h*.32,1], [x+dx,y+h*.63,z,h*.17,.83], [x+dx,y+h,z,.006,.74]], 5);
  }
  function tree(x, y, z, h, distant = false) {
    const r = h * (.022 + rand() * .009), bend = h * (rand() - .5) * .22;
    const drift = h * (rand() - .5) * .16, twist = rand() * turn;
    const shaft = [[x,y-.19,z,r*2.52,1,.29], [x,y+h*.09,z,r*1.6,.89,.23],
      [x+bend*.09,y+h*.24,z+drift*.12,r*1.19,.76,.13],
      [x+bend*.31,y+h*.53,z+drift*.41,r,.47],
      [x+bend*.78,y+h*.78,z+drift*.69,r*.68,.22], [x+bend,y+h,z+drift,r*.17,0]];
    log(shaft, distant ? 6 : 16, undefined, twist);
    const count = distant ? 4 : 7;
    for (let i = 0; i < count; i++) {
      const t = i / count, a = twist + i * 2.4 + rand() * .45;
      const height = .45 + t * .43 + rand() * .05;
      const reach = h * (.25 - .09 * t + rand() * .09);
      const u = cos(a) * reach, v = sin(a) * reach;
      const sx = x + bend * (height * 1.35 - .36), sy = y + h * height, sz = z + drift * (height * 1.1 - .17);
      const jointY = sy + h * (.05 + rand() * .048), tipY = jointY + h * (.016 + rand() * .056);
      const mx = sx + u * .43 - v * .06, mz = sz + v * .43 + u * .06;
      log([[sx,sy,sz,r*.65,.56], [mx,jointY,mz,r*.41,.35], [sx+u,tipY,sz+v,r*.07,.12]], distant ? 3 : 5, a);
      const radius = h * (.138 + rand() * .073);
      crown(sx + u, tipY + radius * .15, sz + v, radius, .83 + .28 * t);
      if (!distant) {
        crown(mx, jointY + radius * .28, mz, radius * .76, .79 + .18 * t);
        for (let j = 0; j < 3; j++) {
          const f = rand(), len = h * (.08 + rand() * .22);
          wood.brush('moss', mx + f * (sx + u - mx), jointY + f * (tipY - jointY) - len * .39,
            mz + f * (sz + v - mz), len * (.28 + rand() * .33), len, a + rand() - .5, .04, .56, 1.2);
        }
      }
    }
    crown(x + bend, y + h, z + drift, h * .24, 1.17);
    if (!distant) crown(x + bend - h * .06, y + h * 1.045, z + drift, h * .16, 1.29);
    return r * 2.06;
  }

  function lily(x, z, size, bloom) {
    const top = .026 + rand() * .012;
    shade.brush('contact', x, .011, z, size * 3.3, size * 3.3, 0, flat);
    wood.brush('pad', x, top, z, size * 2, size * 1.81, rand() * turn, flat, .69 + rand() * .47);
    if (!bloom) return;
    // Two staggered whorls of pointed petals, from rose at the base to ivory.
    for (let i = 0; i < 16; i++) {
      const a = i * turn / 8 + (i >= 8 ? PI / 8 : 0), u = cos(a) * size, v = sin(a) * size;
      const r = i < 8 ? .51 : .29, up = i < 8 ? .35 : .51;
      const k = wood.point(x, top + .01, z, 'white', 0, 0, 1, 0xf48691);
      wood.point(x + u * .23 - v * .14, top + size * .15, z + v * .23 + u * .14, 'white', 0, 0, 1, 0xffdae0);
      wood.point(x + u * r, top + size * up, z + v * r, 'white', 0, 0, 1.25, 0xfff7e7);
      wood.point(x + u * .23 + v * .14, top + size * .15, z + v * .23 - u * .14, 'white', 0, 0, 1, 0xfff8ea);
      wood.face(k, k + 1, k + 2, k + 3);
    }
    const pollen = size * .16;
    const k = wood.point(x - pollen, top + pollen, z, 'white', 0, 0, 1, 0xffad29);
    wood.point(x, top + pollen * 2, z - pollen, 'white', 0, 0, 1, 0xffe36d);
    wood.point(x + pollen, top + pollen, z, 'white', 0, 0, 1, 0xffad29);
    wood.point(x, top + pollen * 2, z + pollen, 'white', 0, 0, 1, 0xffee8e);
    wood.face(k, k + 1, k + 2, k + 3);
  }

  for (const side of [-1, 1]) {
    for (const [x, z, h] of [[9,9,8.7], [9,-9,10.3], [12,-5,7.4]]) {
      const px = x * side, py = ground(px, z);
      const radius = tree(px, py, z, h + rand() * .95);
      obstacle(px, z, radius);
      stampGround('shade', px + 1.12, z + .68, 6.7);
      stampGround('contact', px, z, 2.8);
      for (let j = 0; j < 11; j++) {
        const a = rand() * turn, d = radius * (1 + rand() * .93);
        const u = px + d * cos(a), v = z + d * sin(a), y = ground(u, v);
        if (j < 4) knee(u, y, v, .21 + rand() * .29);
        else tuft(u, y, v, .26 + rand() * .38, j === 6 ? 'flowers' : 'grass');
      }
    }
    for (const [x, z] of [[5.35,-1.7], [5.14,1.16], [5,2.77]]) {
      const cx = side * x, cz = z + rand() * .32;
      for (let j = 0; j < 12; j++) {
        const a = j * 2.4, d = sqrt(j) * .29;
        const u = cx + d * cos(a), v = cz + d * sin(a);
        const r = j ? .12 + rand() * .21 : .34;
        if (Math.abs(u) > 4.5 + r && shore(u, v) < -r) lily(u, v, r, j === 0);
      }
    }
    for (const [x,z] of [[6.5,-2.1], [6.9,.85], [5.72,3.54], [7,5.3], [5.1,-7.2], [14.2,8.7], [7.6,15.2], [13.4,-10.8]]) {
      for (let j = 0; j < 8; j++) {
        const u = x * side + rand() * 1.47 - .74, v = z + rand() * 1.35 - .67;
        const d = shore(u, v);
        if (d < -.21) continue;
        const h = .21 + rand() * .33;
        if (d < .5) tuft(u, ground(u, v), v, h * 1.57, j % 3 ? 'grass' : 'rush');
        else tuft(u, ground(u, v), v, h, j % 3 ? 'grass' : 'flowers');
      }
    }
  }
  // Broken drifts of flowering grass at the lip of the sand paths.
  for (let i=0;i<64;i++) {
    const angle=i*2.4,r=i%2?10.3:16.5;
    const x=r*cos(angle),z=r*sin(angle);
    if(Math.min(Math.abs(x),Math.abs(z))<3)continue;
    for(let j=0;j<7;j++) {
      const u=x+rand()*1.8-.9,v=z+rand()*1.8-.9;
      tuft(u,ground(u,v),v,.15+rand()*.27,j%4?'grass':'flowers');
    }
  }
  // Two loose rafts near the bank frame the float without covering the lanes.
  for (const side of [-1,1]) {
    for(let j=0;j<12;j++) {
      const x=side*(3.28+rand()*1.04), z=3.62+rand()*1.17;
      lily(x,z,.13+rand()*.16,j===0||j===6);
    }
    for(let j=0;j<8;j++) {
      const x=side*(4.15+cos(j*2.4)*.48),z=-4.06+sin(j*2.4)*.38;
      lily(x,z,.13+j*.014,j===3);
    }
  }
  for(const [x,z] of [[-23.9,-1.58],[-24.5,1.74],[-25.86,-2.14],[1.98,15.46],[4.36,16.3],[5,15.87],[-2.61,19.19],[2.43,19.65]]) {
    for(let j=0;j<7;j++) {
      const u=x+rand()*.87-.44, v=z+rand()*.61-.31;
      tuft(u,ground(u,v),v,.12+rand()*.22,j%4?'grass':'flowers');
    }
  }
  wood.add(scene, solid);
  shade.add(scene, soft);
  wood = batch(tiles);
  shade = batch(tiles);

  // Low mats of floating sedge. The shoreline, the roots and the reeds all
  // follow the same lobed ellipse; only the outer fringe is submerged.
  function islet(x, z, rx, rz, h, distant = false) {
    const phase = rand() * turn, n = distant ? 12 : 26;
    const edge = a => .94 + .067 * sin(a * 3 + phase) + .047 * cos(a * 5 - phase) + .024 * sin(a * 8);
    for (const [scale,y,light,ink] of [[.001,.4,.52,0xc0daa3],[.58,.33,1.08,0xfffdec],[.92,.135,.82,0xdbffcb],[1.06,-.12,.33,0x68d8cf]]) {
      for (let j = 0; j <= n; j++) {
        const a = j * turn / n, d = scale * edge(a), u = d * cos(a), v = d * sin(a);
        const k = wood.point(x + rx * u, y, z + rz * v, 'meadow', .5 + u * .41, .5 + v * .41, light, ink);
        if (scale > .01 && j) wood.face(k - n - 2, k - n - 1, k, k - 1);
      }
    }
    tree(x, .35, z, h, distant);
    shade.brush('contact', x, .012, z, rx * 4.15, rz * 4.15, 0, flat);
    if (!distant) {
      shade.brush('reflection', x, .014, z + rz * .8 + h * .27, h * .49, h * .69, 0, flat);
    }
    for (let j = 0; j < (distant ? 9 : 26); j++) {
      const a = rand() * turn, d = edge(a) * (.31 + rand() * .56);
      const size = .34 + rand() * .71;
      crown(x + rx * cos(a) * d, .17 + size * .38, z + rz * sin(a) * d, size, .84 + rand() * .43, true);
    }
    if (distant) return;
    for (let j = 0; j < 52; j++) {
      const a = rand() * turn, d = edge(a) * (.79 + rand() * .22);
      const u = x + rx * d * cos(a), v = z + rz * d * sin(a);
      const kind = j % 9 === 0 ? 'rush' : j % 11 === 0 ? 'flowers' : 'grass';
      tuft(u, .051, v, .38 + rand() * .73, kind);
      if (j < 9) knee(u, .045, v, .39 + rand() * .49);
      if (j >= 22) continue;
      const f = edge(a) * (1.09 + rand() * .38);
      const px = x + rx * f * cos(a), pz = z + rz * f * sin(a);
      if (pz < -39.5 || Math.abs(px) > 6.35) lily(px, pz, .16 + rand() * .25, j % 12 === 0);
    }
  }
  // Leave the casting lane and the dip in the distant treeline open.
  for (const patch of [
    [-9.55,-29.6,2.85,3.4,10.9], [9.58,-30.7,2.86,3.7,8.8],
    [-8.33,-35.7,2.02,3.37,9.3], [8.8,-36.6,2.35,3.56,11.3],
    [-12.7,-37.4,3.5,4.46,7.6], [13.5,-38.5,3.7,3.8,8.4],
    [-6.25,-44.3,3.2,4.1,8.2], [6.85,-45.9,3.94,4.73,7.5],
    [-11.2,-46.5,3.91,4.2,10.8], [12.5,-48.7,4.2,3.85,9.5],
    [-4.56,-53.8,4.84,3.4,6.65], [3.86,-56.1,5.8,3.7,6.27]
  ]) islet(...patch);
  wood.add(scene, solid);
  shade.add(scene, soft);
  wood = batch(tiles);
  shade = batch(tiles);
  for (let row = 0; row < 3; row++) {
    const span = 5 + row;
    for (let i = -span; i <= span; i++) {
      if (!row && Math.abs(i) < 2) continue;
      const x = i * 5.3 + rand() * 3 - 1.5, z = -51 - row * 10 - rand() * 7;
      const h = 6 + rand() * 5.6 + Math.min(3, Math.abs(x) * .18);
      islet(x, z, 3.5 + rand() * 2.6, 3.4 + rand() * 2.4, h, true);
    }
  }
  for(let i=-12;i<=12;i++) {
    crown(i*3.1,1.18,-71-rand()*6,3.8+rand(),.8,true);
  }
  wood.add(scene, solid);
  shade.add(scene, soft);
  return (_seconds, warm) => {
    solid.color.setRGB(1 + .15 * warm, 1 - .31 * warm, 1 - .15 * warm);
    soft.color.copy(solid.color);
  };
}
