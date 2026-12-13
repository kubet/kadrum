// An orthographic paper theatre. Project the world anchors first; solve elbows and
// knees in the picture plane, so the hands and soles land on those exact pixels.
import { centerX, halfWidth } from './world.js';
import { angle, bend, lipHeight } from './motion.js';

const tau = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
function smooth(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
const ink = '#11152e', shell = '#ffdb91', amber = '#fc873e', ruby = '#ed3943', ice = '#a4ffef';

export function stage(canvas) {
  const back = document.createElement('canvas'), screen = canvas.getContext('2d');
  let c, w, h, night, scale, seed, cos, sin, tilt, cx, cy, cz;
  function rnd() {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  function fade(y, end, ...colors) {
    const g = c.createLinearGradient(0, y, 0, end);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  function poly(color, ...points) {
    c.beginPath(); c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.fillStyle = color; c.fill();
  }
  function line(color, width, x, y, u, v) {
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
  }
  function oval(color, x, y, a, b = a, tilt = 0) {
    c.beginPath(); c.ellipse(x, y, a, b, tilt, 0, tau); c.fillStyle = color; c.fill();
  }
  function halo(color, x, y, r) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
    oval(g, x, y, r);
  }
  function backdrop() {
    c = back.getContext('2d'); seed = 344;
    c.fillStyle = night ? fade(0, h * .65, '#0f1232', '#243e97', '#4275bb', '#ff7292') :
      fade(0, h * .66, '#213863', '#946695', '#fd957a', '#ffe497');
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) oval('#fff9dcaa', rnd() * w, rnd() * h * .33, .3 + rnd() * h * .001);
    const x = w * (night ? .72 : .24), y = h * .31, r = Math.min(h, w) * .075;
    halo(night ? '#75edff99' : '#ffb667', x, y, r * 4.5);
    oval(night ? '#c1f9fa' : '#ffeeaf', x, y, r);
    for (let i = 0; i < 23; i++) {
      const a = rnd() * w, b = h * (.19 + rnd() * .28), len = h * (.07 + rnd() * .34);
      poly(night ? '#617cde55' : '#ffb19077', a - len, b, a - len * .13, b - 3, a, b - len * .05,
        a + len * .2, b - 5, a + len, b - 4, a + len * .1, b + 1);
    }
    if (night) city();
    else canyon();
    // Fine paper fibres, baked once, not shimmering noise over the moving figure.
    for (let i = 0; i < w * h / 20; i++) {
      c.fillStyle = rnd() < .5 ? '#160e3510' : '#fff3d814';
      c.fillRect(w * rnd(), h * rnd(), 1 + rnd() * 2, 1);
    }
    c = screen;
  }
  function canyon() {
    for (let j = 0; j < 3; j++) {
      const base = h * (.56 + .09 * j);
      const tint = ['#d4787b', '#a6536d', '#633961'][j];
      for (let x = -h * .2; x < w; ) {
        const s = x / h * 340 + j * 235;
        const width = h * (.1 + rnd() * .2), peak = base - h * (.1 + halfWidth(s) * .005 + rnd() * .09 + centerX(s) * .002);
        const u = x + width * .44, v = x + width * .78;
        poly(tint, x - width, base, x, peak + .12 * h, u - 8, peak + 12, u, peak, v, peak + 3,
          v + 5, peak + 15, v + width * .25, peak + .12 * h, x + width * 2, base);
        poly('#ffb07d60', x, peak + .12 * h, u - 8, peak + 12, u, peak, v, peak + 3, u + 2, peak + 5, u + 1, peak + .075 * h);
        x += width;
      }
      c.fillStyle = tint; c.fillRect(0, base - 2, w, h);
      c.fillStyle = fade(base - .12 * h, base, '#ffb97900', '#ffb17a77');
      c.fillRect(0, base - .12 * h, w, h * .12);
    }
    // The flyer's folded wing and two fading contrails.
    c.save(); c.translate(w * .69, h * .25); c.scale(h / 680, h / 680); c.rotate(-.16);
    poly('#ffebb968', -146, 14, -25, -5, -20, -3);
    poly('#ffebb968', -92, 26, -4, 7, -3, 10);
    poly('#fff8d3', -30, -5, 37, -8, -4, 11, -9, 2);
    poly('#ef623b', -9, 2, 37, -8, -6, 6);
    c.restore();
  }
  function city() {
    for (let j = 0; j < 3; j++) {
      const color = ['#514e94', '#303271', '#172657'][j];
      for (let x = 0; x < w; ) {
        const a = h * (.018 + rnd() * .065), y = h * (.32 + .08 * j + .17 * rnd());
        c.fillStyle = color; c.fillRect(x, y, a, h);
        c.fillRect(x + a * .13, y - a * .23, a * .39, a * .25);
        if (rnd() < .22) {
          line(color, 2, x + 7, y, x + 7, y - a * 1.7);
          halo('#ff366c', x + 7, y - a * 1.7, h * .013);
        }
        for (let k = y + 3; k < h * .75; k += 7) {
          c.fillStyle = rnd() < .33 ? '#faae8188' : '#6edce766';
          for (let u = x; u < x + a - 5; u += 6) if (rnd() < .23) c.fillRect(u, k, 3, 2);
        }
        x += a + 1;
      }
    }
    c.fillStyle = fade(h * .53, h * .73, '#4644eb00', '#64afffa6');
    c.fillRect(0, h * .53, w, h * .2);
    for (let i = -1; i < 6; i++) {
      const x = w * (.12 + i * .42), y = h * .42;
      line(ink, h * .014, x, y, x, h * .72);
      for (let j = -4; j <= 4; j++) line('#233567', h * .002, x, y, x + w * j * .045, h * .59);
      oval('#ff7777', x, y, 2);
    }
    line(ink, h * .016, 0, h * .59, w, h * .59);
    line('#ff87b1', h * .002, 0, h * .58, w, h * .58);
  }
  function project(x, y, z) {
    const dx = x - cx, dz = z - cz;
    return [dx * cos - dz * sin, cy - y + tilt * (dx * sin + dz * cos)];
  }
  function shelf(scene) {
    const [x, y] = project(bend, lipHeight, 0), [fx, fy] = project(0, 0, 0);
    const left = 1.86, right = 3.78;
    const a = project(bend - left, lipHeight, 0), b = project(bend + right * Math.cos(angle), lipHeight, -right * Math.sin(angle));
    const far = project(bend - left + right * Math.cos(angle), lipHeight, -right * Math.sin(angle));
    c.fillStyle = fade(fy - .48, fy + .9, '#e18859', '#673256', '#251e3e');
    c.fillRect(-10, fy - .48, 20, 10);
    seed = 88;
    for (let i = 0; i < 80; i++) {
      const u = fx - 5 + rnd() * 10, v = fy + rnd() * .9;
      oval('#f5a57755', u, v, .03 + rnd() * .18, .008);
    }
    poly(fade(y - .56, y + .1, '#9d4f59', '#ffb863'), ...a, ...far, ...b, x, y);
    for (const [u, v] of [a, b]) {
      const lit = u < x, width = lit ? left : right;
      c.save(); c.transform((u - x) / width, (v - y) / width, 0, 1, x, y);
      c.beginPath(); c.rect(0, -.4, width, lipHeight + .4); c.clip();
      c.fillStyle = lit ? '#503454' : '#913f51'; c.fillRect(0, 0, width, lipHeight);
      for (let j = 0; j < 6; j++) {
        const dy = j * .36;
        for (let i = 0; i < width;) {
          const len = .34 + rnd() * 1.4, cut = rnd() * .05 + .025;
          poly(lit ? ['#834362', '#69395c', '#513158'][j % 3] : ['#ba5a4b', '#b6534b', '#9c474c'][j % 3],
            i, dy + .022, i + len, dy, i + len - cut, dy + .35, i + .01, dy + .35);
          poly('#241b4044', i, dy + .07, i + len * .7, dy + .28, i + len, dy + .15, i + len - cut, dy + .35, i, dy + .35);
          poly('#ffb87455', i, dy, i + len, dy, i + len - cut, dy + .03, i + .05, dy + cut);
          for (let k = 0; k < 8; k++) {
            c.fillStyle = rnd() < .5 ? '#e7816933' : '#32173344';
            c.fillRect(i + len * rnd(), dy + .05 + rnd() * .26, rnd() * .12, .005 + rnd() * .02);
          }
          i += len;
        }
      }
      c.fillStyle = fade(0, 1.9, '#1d163a22', '#19173899'); c.fillRect(0, 0, width, lipHeight);
      line('#ffbe75', .024, 0, 0, width, 0);
      for (let i = 1.18; i < width; i += .05 + rnd() * .24) {
        const size = rnd() * .18 + .05;
        for (let l = -2; l <= 2; l++) oval(l % 2 ? '#373855' : '#287174', i, -.02, size * .2, size, l * .55);
        oval('#ff7a42', i, -size, .032);
      }
      c.restore();
    }
    const air = Math.min(Math.abs(scene.body.y - lipHeight), scene.body.y);
    const opacity = 1 - smooth(air / .55);
    if (opacity) {
      const p = project(scene.body.x, scene.body.y > 1.75 ? lipHeight : 0, scene.body.z);
      c.globalAlpha = opacity; oval('#20132d88', ...p, .39, .041); c.globalAlpha = 1;
    }
  }
  function road(scene) {
    const floor = cy;
    const extent = w / scale;
    c.fillStyle = fade(floor - .4, floor + 1.2, '#141d46', '#32407e', '#151633', '#0b1329');
    c.fillRect(-extent, floor - .4, extent * 2, 10);
    for (const y of [-.4, -.31, .49, .55]) line(y < 0 ? '#3d91c1' : '#67527d', .012, -extent, floor + y, extent, floor + y);
    const travel = -cz + cx;
    for (let j = -10; j <= 10; j++) {
      const x = j * 1.5 - travel % 1.5;
      line('#161d3f', .012, x, floor - .4, x - .5, floor + .7);
      line('#80d8fc', .023, x, floor - .32, x + .24, floor - .32);
      line('#ffc481', .023, x, floor + .51, x + .6, floor + .51);
    }
    if (scene.time < 1.75) {
      const p = project(scene.deck.x, 0, scene.deck.z);
      const x = p[0] - smooth((scene.time - 1.4) / .35) * 9;
      line('#0c142a', .115, x - .62, p[1] + .057, x + .6, p[1] + .057);
      line('#f77157', .014, x - .62, p[1] + .05, x + .6, p[1] + .05);
    }
    const p = project(scene.body.x, 0, scene.body.z);
    oval('#0a0b27bb', ...p, .35, .033);
  }
  function scooter({ base, motion }) {
    const [x, y] = project(base.x, 0, base.z);
    c.save(); c.translate(x, y);
    const heading = base.yaw + Math.atan2(sin, cos);
    c.transform(Math.sin(heading), -Math.cos(heading) * tilt, 0, 1, 0, 0);
    oval('#080c1fcc', 0, 0, 1.09, .074);
    halo('#31f6f755', 0, .08, .68);
    for (const wheel of [-.71, .72]) {
      c.save(); c.translate(wheel, -.326);
      oval('#0a0e24', 0, 0, .332); oval('#657697', 0, 0, .27); oval('#142748', 0, 0, .25);
      oval('#52e2e3', 0, 0, .215); oval('#121c39', 0, 0, .201);
      c.rotate(tau * motion.phase);
      for (let i = 0; i < 6; i++) {
        poly('#36476e', 0, .035, .182, .075, .164, .105, 0, 0);
        c.rotate(tau / 6);
      }
      oval('#95aaba', 0, 0, .072); oval(ink, 0, 0, .041); c.restore();
    }
    line('#212847', .104, -.71, -.32, 0, -.49);
    line('#a1b3c5', .054, .72, -.33, .46, -1.12);
    line(ink, .045, .46, -1.12, .56, -1.28);
    line(ink, .046, .39, -1.28, .61, -1.28);
    poly('#1c2445', -.89, -.84, -.36, -.94, .08, -.89, .26, -.8, .38, -1.21,
      .76, -1.16, .86, -.93, .59, -.79, .29, -.25, -.26, -.26, -.51, -.65);
    poly('#047589', -.88, -.84, -.32, -.93, .09, -.84, .41, -.62, .28, -.39, -.54, -.67);
    poly('#10b2b7', -.71, -.83, -.23, -.91, .03, -.81, -.35, -.68);
    poly('#d2fff1', -.86, -.84, -.36, -.955, .03, -.91, -.23, -.88);
    line(ink, .101, -.31, -.904, .11, -.904);
    line('#6c85a8', .019, -.31, -.946, .11, -.946);
    poly('#fa6746', .32, -.79, .44, -1.23, .79, -1.17, .88, -.93, .61, -.86);
    poly('#ffd799', .44, -1.23, .79, -1.17, .85, -1.11, .46, -1.17);
    poly('#adeef622', .84, -1.04, 3.8, -.81, 3.8, -.25, .88, -.96);
    line(ice, .055, .71, -1.07, .855, -1.035);
    line('#ff4c53', .058, -.88, -.84, -.77, -.79);
    halo('#f53162ad', -.89, -.83, .23); halo('#8affffb8', .86, -1.03, .27);
    c.restore();
  }
  function limb(a, b, bend, length, width, color, trim) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    const arc = bend * Math.sqrt(Math.max(0, length * length - d * d * .25)) / Math.max(d, .08);
    const x = a[0] + dx * .5 + arc * dy, y = a[1] + dy * .5 - arc * dx;
    line(ink, width * 1.16, ...a, x, y); line(ink, width, x, y, ...b);
    line(color, width * .98, ...a, x, y);
    line(color, width * .81, x, y, ...b);
    line(trim, width * .13, a[0] + .014, a[1] - .025, x + .023, y - .025);
    oval(trim, x, y, width * .31, width * .25);
    line(ink, .028, mix(x, b[0], .7), mix(y, b[1], .7), ...b);
  }
  function rider(scene) {
    const { frame, body, time, motion, reduced } = scene;
    const weight = motion ? frame.contacts.weight : 0;
    const climb = frame.state === 'pull' ? frame.phase : 0;
    const hanging = night || (frame.state === 'free' && time > 1.2) ? 0
      : smooth((time - .8) / .4) * (1 - smooth((climb - .31) / .55));
    const stride = night ? 0 : Math.max(0, Math.min(3, (1.93 - body.z) / .54));
    const tuck = night ? 0 : .16 * smooth((time - .62) / .24) * (1 - smooth((time - .91) / .22)) + .21 * Math.sin(climb * Math.PI);
    const [hx, hy] = project(body.x, body.y + .91 * (1 - weight) - tuck, body.z);
    const yaw = body.yaw, dx = Math.cos(yaw), dz = Math.sin(yaw);
    const run = motion ? motion.speed / 6 : 0;
    const lean = night ? .07 + weight * (.06 + run * .12) : .13 - .18 * hanging - .12 * smooth((time - 2.5) / .28);
    const sx = hx + lean, sy = hy - Math.sqrt(.26 - lean * lean);
    const speed = reduced ? 0 : (motion ? run : 1 - smooth(time / 1.4));
    function leg(side) {
      const offset = side * .11;
      const step = Math.min(3, Math.floor((stride + (side > 0 ? 1 : 0)) / 2) * 2 - (side > 0 ? 1 : 0));
      const fraction = Math.max(0, Math.min(1, stride - step));
      const foot = mix(Math.max(0, step), Math.min(3, step + 2), smooth(fraction));
      const walk = night ? 0 : 1 - smooth((time - .89) / .31);
      const z = mix(body.z, 1.93 - foot * .54, walk) + dz * offset;
      const lift = .16 * Math.sin(fraction * Math.PI) * walk + hanging * (.13 + side * .09) + .27 * Math.sin(climb * Math.PI);
      const [x, y] = project(body.x + dx * offset, body.y + lift, z);
      const target = night ? project(scene.base.x + dz * .22 + dx * side * .18, .28, scene.base.z - dx * .22 + dz * side * .18) : [x, y];
      const ax = mix(x, target[0], weight), ay = mix(y, target[1], weight) - .068;
      limb([hx + side * .052, hy], [ax, ay], side > 0 ? .9 : .53, .445, .141, side > 0 ? '#334469' : '#252745', '#6c7f9b');
      line(ink, .122, ax - .019, ay, ax + .117, ay + .007);
      line('#b76242', .047, ax - .04, ay - .033, ax + .08, ay - .019);
      line(shell, .015, ax + .1, ay + .054, ax + .155, ay + .037);
    }
    function arm(side) {
      const a = [sx + side * .082, sy + .038];
      const hold = side > 0 ? frame.contacts.right : frame.contacts.left;
      const target = night ? project(scene.base.x + dz * .49 + dx * side * .19, 1.28, scene.base.z - dx * .49 + dz * side * .19)
        : hold ? project(hold.x, hold.y, hold.z) : project(side * .25, lipHeight, 0);
      const locked = night ? smooth((weight - .35) / .6) : hanging * (1 - smooth((climb - .48) / .22));
      const swing = night ? 0 : side * .27 * Math.sin(Math.PI * stride) * (1 - smooth(time - .4));
      const b = [mix(hx + .16 + swing, target[0], locked), mix(hy + .1 - Math.abs(swing), target[1], locked)];
      limb(a, b, -.73, .345, .126, side > 0 ? amber : '#bb4c3a', shell);
      oval(ink, ...b, .076, .067);
      line('#f5b556', .028, b[0] - .04, b[1] - .039, b[0] + .03, b[1] - .045);
    }
    leg(-1); arm(-1);
    if (night) scooter(scene);
    leg(1);
    c.save(); c.translate(hx, hy); c.rotate(Math.atan2(lean, hy - sy));
    line(ink, .256, -.026, -.39, 0, -.016);
    poly('#bb432b', -.185, -.47, .061, -.57, .205, -.435, .142, -.105, -.14, -.068);
    poly(amber, -.159, -.473, .061, -.54, .168, -.413, .054, -.169, -.096, -.208);
    poly(shell, -.122, -.466, .061, -.54, .17, -.416, .015, -.426);
    line(ink, .071, -.135, -.076, .134, -.087);
    line('#ffc576', .03, .057, -.084, .104, -.086);
    line(ink, .191, -.188, -.401, -.2, -.188);
    line('#346284', .133, -.193, -.406, -.204, -.215);
    line('#88abaf', .022, -.226, -.433, -.17, -.43);
    line(ink, .04, -.264, -.318, -.136, -.308);
    const flutter = reduced ? 0 : Math.sin(time * 7) * .05;
    poly('#8e1739', .03, -.543, -.42, -.45, -.61 - .3 * speed, -.51 + flutter, -.34, -.56);
    poly(ruby, .06, -.506, -.2, -.45, -.44, -.492 + flutter, -.61 - .33 * speed, -.45 + flutter,
      -.55 - .16 * speed, -.55 + flutter, -.37, -.58 + flutter, -.16, -.545, -.056, -.606);
    line('#ff8561', .026, -.16, -.548, .022, -.572);
    oval(ink, .02, -.681, .179, .201);
    oval(shell, .012, -.719, .177, .163);
    oval(night ? '#345979' : '#f48733', -.029, -.708, .132, .134);
    const face = night ? 1 : Math.sin(yaw + Math.atan2(sin, cos));
    line(ink, .13, .021 * face, -.69, .16 * face, -.69);
    line('#31718d', .084, .055 * face, -.703, .167 * face, -.695);
    line(ice, .024, .106 * face, -.727, .188 * face, -.711);
    poly('#fff2bd', -.107, -.792, -.039, -.851, .073, -.865, -.001, -.823);
    oval('#1b2b44', -.06, -.679, .06); oval('#91caca', -.06, -.679, .033);
    c.restore();
    arm(1);
  }
  return scene => {
    const ratio = Math.min(devicePixelRatio, 2), width = Math.round(innerWidth * ratio), height = Math.round(innerHeight * ratio);
    if (night !== !!scene.motion || w !== width || h !== height) {
      night = !!scene.motion; w = width; h = height;
      canvas.width = back.width = w; canvas.height = back.height = h;
      backdrop();
    }
    c.drawImage(back, 0, 0);
    const { camera } = scene;
    const orbit = night ? 1.02 + camera.yaw * .6 : 1.08 + camera.yaw * .45;
    sin = Math.sin(orbit); cos = Math.cos(orbit); tilt = night ? .14 : .21;
    cx = camera.x; cz = camera.z; cy = camera.y + (night ? 0 : 1.08);
    scale = Math.min(h * .248, w * (night ? .33 : .433));
    const shift = night ? (1 - scene.frame.contacts.weight) * .4 : 0;
    c.save(); c.translate(w * .47 + shift * scale, h * (night ? .5 : .465));
    c.scale(scale, scale); c.lineCap = 'round'; c.lineJoin = 'round';
    if (night) road(scene); else shelf(scene);
    rider(scene);
    c.restore();
  };
}
