// Paint the still water column once per viewport. Work in CSS pixels.
export function paintReef(canvas, w, h) {
  const scale = Math.min(2, devicePixelRatio);
  canvas.width = w * scale;
  canvas.height = h * scale;
  const c = canvas.getContext('2d');
  c.scale(scale, scale);
  let seed = 267;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const unit = Math.min(w, h);
  const sun = w * .68;
  const sea = c.createRadialGradient(sun, 0, 0, sun, 0, h * 1.06);
  for (const [stop, tint] of [[0,'#bcfff5'], [.13,'#32c7d5'], [.31,'#117fa8'], [.52,'#11498a'], [.75,'#0a265a'], [1,'#040f29']]) {
    sea.addColorStop(stop, tint);
  }
  c.fillStyle = sea;
  c.fillRect(0, 0, w, h);

  // Uneven shallow ripples scatter the sun into curtains.
  for (let i = 0; i < 150; i++) {
    const x = w * (random() * 1.2 - .1), bottom = sun + (x - sun) * 2.2 - h * .26;
    const span = w * (.003 + random() ** 3 * .11);
    const shaft = c.createLinearGradient(0, 0, 0, h * (.35 + .7 * random()));
    const alpha = .012 + .06 * random();
    shaft.addColorStop(0, random() < .4 ? `rgb(0 26 78 / ${alpha})` : `rgb(149 255 245 / ${alpha})`);
    shaft.addColorStop(1, '#81faff00');
    c.fillStyle = shaft;
    c.beginPath();
    c.moveTo(x, 0); c.lineTo(x + span, 0);
    c.lineTo(bottom + span * 2.3, h); c.lineTo(bottom, h); c.fill();
  }
  for (let i = 0; i < w * 2; i++) {
    const x = w * random(), u = random() ** 2, y = h * .19 * u;
    const length = (.003 + random() ** 2 * .084) * w;
    c.fillStyle = random() < .55 ? '#002563' : '#dafffa';
    c.globalAlpha = (1 - u) * .32 * random();
    c.beginPath();
    c.ellipse(x, y, length, 1 + random() * u * 4, (x / w - .6) * .25, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  // Swim silhouettes in loose schools, well behind the subject.
  for (const [cx, cy, direction] of [[.18, .27, 1], [.77, .57, -1], [.39, .69, 1]]) {
    for (let i = 0; i < 25; i++) {
      const x = (random() - .5) * unit * .34, size = unit * (.005 + .02 * random());
      c.save();
      c.translate(cx * w + x, cy * h - x * .26 + (random() - .5) * unit * .11);
      c.rotate(-.27 + .23 * random());
      c.scale(size * direction, size);
      c.fillStyle = '#041b3e80';
      c.beginPath();
      c.moveTo(-1, 0); c.quadraticCurveTo(-.12, -.46, .74, .03);
      c.lineTo(1, -.4); c.lineTo(.96, .4); c.lineTo(.74, .04);
      c.quadraticCurveTo(-.1, .53, -1, 0); c.fill();
      c.restore();
    }
  }

  function coral(x, y, length, angle, depth) {
    const px = x + length * Math.sin(angle), py = y - length * Math.cos(angle);
    c.lineWidth = Math.max(.65, length * .16);
    c.beginPath(); c.moveTo(x, y);
    c.quadraticCurveTo(x + length * Math.sin(angle) * .25, y - length * .56, px, py); c.stroke();
    if (!depth) return;
    coral(px, py, length * (.53 + .34 * random()), angle - .68 * random(), depth - 1);
    coral(px, py, length * (.5 + .37 * random()), angle + .78 * random(), depth - 1);
  }
  c.lineCap = 'round';
  for (let layer = 0; layer < 3; layer++) {
    const tint = ['#10376b', '#081f43', '#04152e'][layer];
    c.fillStyle = c.strokeStyle = tint;
    const n = Math.ceil(w / 9), ridge = new Path2D();
    ridge.moveTo(0, h);
    let rough = 0;
    for (let i = 0; i <= n; i++) {
      rough = rough * .82 + (random() - .5) * unit * .044;
      const u = i / n, x = u * w, slope = Math.abs(u - .48) * 2;
      const y = (.79 + layer * .13 - slope ** 2 * (.43 - layer * .055)) * h + rough;
      if (random() < .22) coral(x, y + 9, unit * (.01 + random() * .046), 1.3 * (.5 - u), 5);
      ridge.lineTo(x, y);
    }
    ridge.lineTo(w, h);
    c.fill(ridge);
  }
  for (let i = 0; i < 18; i++) {
    const side = i % 2, x = w * Math.abs(side - .16 * random() ** 2), y = h * (.81 + random() * .23);
    c.strokeStyle = ['#156276', '#be5a48', '#197790', '#ff9168', '#06102a'][i % 5];
    coral(x, y, unit * (.029 + random() * .052), (side ? -1 : 1) * random(), 7);
  }
  // Pools of folded sponge and pearl tips catch the grazing light on the near reef.
  for (let i = 0; i < 80; i++) {
    const side = i % 2, x = w * Math.abs(side - .22 * random()), y = h * (.9 + random() * .15);
    const tint = random() < .18 ? '#f08c62' : '#209094';
    const size = unit * (.008 + .04 * random());
    const edge = c.createLinearGradient(x, y - size, x, y + size);
    edge.addColorStop(0, tint); edge.addColorStop(.24, '#18436a'); edge.addColorStop(.94, '#040e25');
    c.fillStyle = edge;
    for (let j = 0; j < 5; j++) {
      c.beginPath();
      c.ellipse(x + size * (random() - .5), y, size * random() * .5, size, random() * 2 - 1, 0, Math.PI * 2);
      c.fill();
    }
  }
  for (let i = 0; i < w * h / 420; i++) {
    c.fillStyle = random() < .12 ? '#fff5a8' : '#95efff';
    c.globalAlpha = .05 + random() ** 3 * .75;
    c.beginPath(); c.arc(random() * w, random() * h, .34 + random() ** 4 * 1.3, 0, Math.PI * 2); c.fill();
  }
}
