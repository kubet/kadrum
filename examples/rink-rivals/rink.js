export const W = 960, H = 500, RAIL = 30, SIDE = 24, MOUTH = 91, MALLET = 30, DISC = 15, TOKEN_R = 23;
export const GATE_HALF = 46, GATE_OFFSET = 14;
const CX = W / 2, CY = H / 2;

const INK = '#221712';
const CREAM = '#f3ebd7';
const BRASS = '#d5a13d';
const BRASS_HI = '#f3d98d';
const SLATE = '#284257';
const RED_LINE = '#b93e29';

function disc(ctx, x, y, radius, fill, stroke, weight = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = weight; ctx.strokeStyle = stroke; ctx.stroke(); }
}

function segment(ctx, x1, y1, x2, y2, color, weight, dash) {
  ctx.save();
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = weight;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

function box(ctx, x, y, width, height, radius, fill, stroke, weight = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = weight; ctx.strokeStyle = stroke; ctx.stroke(); }
}

function drawCompassStar(ctx, x, y, outer, inner, fill) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / 4;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function paintRink(ctx) {
  // Warm varnished walnut outer cabinet frame
  const wood = ctx.createLinearGradient(0, 0, 0, H);
  wood.addColorStop(0, '#633722');
  wood.addColorStop(0.12, '#4b2717');
  wood.addColorStop(0.88, '#3f2012');
  wood.addColorStop(1, '#58301d');
  box(ctx, 1, 1, W - 2, H - 2, 22, wood, INK, 3);

  // Subtle hand-inked wood grain streaks on the frame
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(3, 3, W - 6, H - 6, 20);
  ctx.clip();
  ctx.strokeStyle = '#25110944';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 18; i++) {
    const y = 7 + i * 28;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(W * 0.3, y + ((i % 3) - 1) * 6, W * 0.7, y - ((i % 3) - 1) * 5, W, y + 2);
    ctx.stroke();
  }
  ctx.restore();

  // Inner dark cabinet bezel
  box(ctx, 13, 11, W - 26, H - 22, 13, '#26150e', '#1a0e09', 2);

  // Stamped brass corner brackets with rivets
  const corners = [
    [5, 5, 1, 1],
    [W - 5, 5, -1, 1],
    [5, H - 5, 1, -1],
    [W - 5, H - 5, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.beginPath();
    ctx.moveTo(4, 34);
    ctx.lineTo(4, 16);
    ctx.quadraticCurveTo(4, 4, 16, 4);
    ctx.lineTo(38, 4);
    ctx.lineTo(38, 12);
    ctx.lineTo(18, 12);
    ctx.quadraticCurveTo(12, 12, 12, 18);
    ctx.lineTo(12, 34);
    ctx.closePath();
    ctx.fillStyle = BRASS;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = INK;
    ctx.stroke();
    disc(ctx, 11, 11, 2.2, BRASS_HI, INK, 1);
    disc(ctx, 30, 8, 1.8, BRASS_HI, INK, 1);
    disc(ctx, 8, 26, 1.8, BRASS_HI, INK, 1);
    ctx.restore();
  }

  // Antique cream-enamel playing bed
  const enamel = ctx.createRadialGradient(CX, CY, 40, CX, CY, CX * 1.05);
  enamel.addColorStop(0, '#f7f1e0');
  enamel.addColorStop(0.75, '#f0e6cf');
  enamel.addColorStop(1, '#e3d5b7');
  box(ctx, RAIL, SIDE, W - RAIL * 2, H - SIDE * 2, 8, enamel, INK, 2.5);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(RAIL, SIDE, W - RAIL * 2, H - SIDE * 2, 8);
  ctx.clip();

  // Fine seeded lithograph enamel grain (subtle, tactile, zero flicker)
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 620; i++) {
    const gx = RAIL + rand() * (W - RAIL * 2);
    const gy = SIDE + rand() * (H - SIDE * 2);
    ctx.fillStyle = i % 3 === 0 ? '#ffffff52' : '#57463513';
    ctx.fillRect(gx, gy, 1.4, 1.4);
  }

  // Faint baked skate-scuff arcs on the enamel bed
  ctx.strokeStyle = '#c4b59655';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 22; i++) {
    const sx = RAIL + 65 + rand() * (W - RAIL * 2 - 130);
    const sy = SIDE + 45 + rand() * (H - SIDE * 2 - 90);
    const sr = 35 + rand() * 75;
    const sa = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, sa, sa + 0.45 + rand() * 0.55);
    ctx.stroke();
  }

  // Subtle side-rail interior shadow for depth
  ctx.strokeStyle = '#3d2a1b26';
  ctx.lineWidth = 8;
  ctx.strokeRect(RAIL, SIDE, W - RAIL * 2, H - SIDE * 2);

  // Vintage litho rink markings
  // Quarter zone lines (subtle slate)
  segment(ctx, 274, SIDE, 274, H - SIDE, '#28425733', 2);
  segment(ctx, W - 274, SIDE, W - 274, H - SIDE, '#28425733', 2);

  // Center red line with vintage double pinstripe
  segment(ctx, CX, SIDE, CX, H - SIDE, '#b93e29bb', 3.5);
  segment(ctx, CX - 6, SIDE + 8, CX - 6, H - SIDE - 8, '#b93e2938', 1, [6, 6]);
  segment(ctx, CX + 6, SIDE + 8, CX + 6, H - SIDE - 8, '#b93e2938', 1, [6, 6]);

  // Center face-off circle + compass star
  disc(ctx, CX, CY, 86, '#e8ddc345', '#28425788', 2.5);
  ctx.save();
  ctx.setLineDash([7, 5]);
  disc(ctx, CX, CY, 71, null, '#28425744', 1.4);
  ctx.restore();
  drawCompassStar(ctx, CX, CY, 16, 6, '#b93e297a');
  disc(ctx, CX, CY, 4, CREAM, INK, 1.5);

  // Goal creases with litho diagonal hatch
  const ends = [
    [RAIL, 1, '#167a6e', '#167a6e24'],
    [W - RAIL, -1, '#c93e22', '#c93e2224'],
  ];
  for (const [gx, dir, teamColor, wash] of ends) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, CY, 114, dir > 0 ? -Math.PI / 2 : Math.PI / 2, dir > 0 ? Math.PI / 2 : Math.PI * 1.5);
    ctx.closePath();
    ctx.fillStyle = wash;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = `${teamColor}33`;
    ctx.lineWidth = 1.5;
    for (let d = -160; d < 160; d += 12) {
      ctx.beginPath();
      ctx.moveTo(gx + dir * 0, CY + d);
      ctx.lineTo(gx + dir * 130, CY + d - dir * 70);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(gx, CY, 114, dir > 0 ? -Math.PI / 2 : Math.PI / 2, dir > 0 ? Math.PI / 2 : Math.PI * 1.5);
    ctx.strokeStyle = `${teamColor}aa`;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Small corner face-off registration marks
    for (const fy of [CY - 156, CY + 156]) {
      const fx = gx + dir * 184;
      disc(ctx, fx, fy, 16, null, `${teamColor}42`, 1.4);
      segment(ctx, fx - 5, fy, fx + 5, fy, `${teamColor}66`, 1.4);
      segment(ctx, fx, fy - 5, fx, fy + 5, `${teamColor}66`, 1.4);
    }
  }
  ctx.restore();

  // Recessed felt goal pockets & brass posts
  for (const [gx, dir, teamColor] of [[RAIL, 1, '#167a6e'], [W - RAIL, -1, '#c93e22']]) {
    const goalStart = CY - MOUTH, goalHeight = MOUTH * 2;
    const pocketX = dir > 0 ? 4 : gx - 1;
    box(ctx, pocketX, goalStart, RAIL - 3, goalHeight, 5, '#1d1612', INK, 2);
    // Twine netting inside the pocket
    for (let y = goalStart + 10; y < CY + MOUTH - 5; y += 10) {
      segment(ctx, gx - dir * 4, y, gx - dir * (RAIL - 5), y, '#e6dac033', 1);
    }
    segment(ctx, gx - dir * 14, goalStart + 4, gx - dir * 14, CY + MOUTH - 4, '#e6dac02e', 1);
    // Team enamel goal-mouth trim stripe
    segment(ctx, gx - dir * 2, goalStart + 4, gx - dir * 2, CY + MOUTH - 4, teamColor, 3);
    // Brass goal posts
    for (const py of [goalStart, CY + MOUTH]) {
      disc(ctx, gx, py, 5.5, BRASS, INK, 1.8);
      disc(ctx, gx - 1.2, py - 1.2, 1.8, BRASS_HI);
    }
  }
}

function drawTokenIcon(ctx, type) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (type === 'split') {
    // Two overlapping pucks diverging
    disc(ctx, -6, -4, 6.2, INK, CREAM, 1.8);
    disc(ctx, 6, 4, 6.2, INK, CREAM, 1.8);
    disc(ctx, -6, -4, 2, BRASS_HI);
    disc(ctx, 6, 4, 2, BRASS_HI);
  } else if (type === 'wall') {
    // Three brass barricade bars
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 3;
    for (const bx of [-7, 0, 7]) {
      ctx.beginPath();
      ctx.moveTo(bx, -9);
      ctx.lineTo(bx, 9);
      ctx.stroke();
    }
    ctx.strokeStyle = BRASS_HI;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-11, -3); ctx.lineTo(11, -3);
    ctx.moveTo(-11, 3); ctx.lineTo(11, 3);
    ctx.stroke();
  } else if (type === 'giant') {
    // Expanding big striker with outward ticks
    disc(ctx, 0, 0, 8.5, CREAM, INK, 2);
    disc(ctx, 0, 0, 3.2, INK);
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.stroke();
    }
  } else if (type === 'curve') {
    // Bold curving spiral arrow
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 1, 8, Math.PI * 0.85, Math.PI * 2.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6.5, -5.5);
    ctx.lineTo(10.5, -1);
    ctx.lineTo(4.8, 0.5);
    ctx.stroke();
    disc(ctx, -1, 1, 2.4, BRASS_HI);
  } else if (type === 'shrink') {
    // Shrinking target arrows pointing inward
    disc(ctx, 0, 0, 5.5, CREAM, INK, 1.8);
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
      ctx.stroke();
    }
  }
}

const TOKEN_STYLE = {
  split:  { bg: '#dca028', rim: '#f8df9c' },
  wall:   { bg: '#284a63', rim: '#b4d0e0' },
  giant:  { bg: '#5a7a32', rim: '#d2e4b0' },
  curve:  { bg: '#842b49', rim: '#f0b8c9' },
  shrink: { bg: '#b94422', rim: '#f7cbb8' },
};

function drawToken(ctx, token, time, portrait) {
  if (!token) return;
  const { x, y, type, warmup, ttl } = token;
  ctx.save();
  ctx.translate(x, y);

  if (warmup > 0) {
    // Telegraphing stamp ring before becoming claimable
    const t = 1 - warmup / 0.7;
    const r = TOKEN_R + (1 - t) * 20;
    ctx.globalAlpha = 0.25 + t * 0.55;
    ctx.setLineDash([5, 4]);
    disc(ctx, 0, 0, r, null, INK, 2);
    ctx.setLineDash([]);
    disc(ctx, 0, 0, 5 + t * 5, `${TOKEN_STYLE[type].bg}66`, INK, 1.5);
    ctx.restore();
    return;
  }

  // Gentle pulse & despawn blink in last 2s
  if (ttl < 2 && Math.floor(ttl * 8) % 2 === 0) ctx.globalAlpha = 0.45;
  const bob = Math.sin(time * 4.5) * 1.5;
  const style = TOKEN_STYLE[type];

  // Grounded ink drop shadow
  disc(ctx, 2, 4, TOKEN_R, '#1f151034');
  ctx.translate(0, bob);
  // Stamped enamel coin
  disc(ctx, 0, 0, TOKEN_R, style.bg, INK, 2.8);
  disc(ctx, 0, 0, TOKEN_R - 4.2, null, style.rim, 1.6);

  // Rotate icon upright in portrait mode
  if (portrait) ctx.rotate(-Math.PI / 2);
  drawTokenIcon(ctx, type);
  ctx.restore();
}

function drawGoalGate(ctx, player, index) {
  const gate = player.gate;
  if (!gate || gate.time <= 0) return;
  const gx = index === 0 ? RAIL + GATE_OFFSET : W - RAIL - GATE_OFFSET;
  const top = CY - GATE_HALF;
  const h = GATE_HALF * 2;
  const w = 11;

  ctx.save();
  // Grounded shadow
  box(ctx, gx - w / 2 + 2, top + 3, w, h, 4, '#1e140f36');
  // Main bumper bar
  box(ctx, gx - w / 2, top, w, h, 4, gate.hp === 1 ? '#d8a642' : BRASS, INK, 2.2);
  // Team enamel stripe & remaining timer indicator inside bar
  const frac = Math.max(0, Math.min(1, gate.time / gate.max));
  const fillH = (h - 10) * frac;
  box(ctx, gx - 2.5, CY - fillH / 2, 5, fillH, 2, player.color);
  // Brass end rivets (show 2 rivets when full HP, cracked seam when 1 HP left)
  disc(ctx, gx, top + 7, 2.3, BRASS_HI, INK, 1);
  disc(ctx, gx, top + h - 7, 2.3, BRASS_HI, INK, 1);
  if (gate.hp === 1) {
    segment(ctx, gx - 5, CY - 4, gx + 5, CY + 4, INK, 2);
    segment(ctx, gx - 5, CY + 6, gx + 5, CY - 2, INK, 1.6);
  }
  ctx.restore();
}

export function paintPlay(ctx, state) {
  const { players, pucks, token, bumpers, particles, rings, serveTime, serveSide, serveAngle, time, portrait, goalFlash, goalSide, leadCore, wideFelt } = state;

  // Vintage brass goal-lamp flash behind the scored net!
  if (goalFlash > 0) {
    const gx = goalSide === 1 ? RAIL - 10 : W - RAIL + 10;
    ctx.save();
    ctx.globalAlpha = Math.min(0.85, goalFlash * 1.4);
    disc(ctx, gx, CY, 34 + (1 - goalFlash) * 44, '#ff6830', BRASS, 4);
    disc(ctx, gx, CY, 16, CREAM);
    ctx.restore();
  }

  // Expanding chalk/ink impact rings
  for (const ring of rings) {
    const t = 1 - ring.life / ring.max;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.72;
    disc(ctx, ring.x, ring.y, ring.start + t * ring.grow, null, ring.color, ring.weight || 2.8);
    ctx.restore();
  }

  // Signature Arena Brass Bumpers (Brass & Duke circuit tables!)
  if (bumpers) {
    for (const bmp of bumpers) {
      const r = bmp.r * (1 + (bmp.hit || 0) * 0.35);
      disc(ctx, bmp.x + 2, bmp.y + 4, r, '#1e140f3a');
      disc(ctx, bmp.x, bmp.y, r, bmp.hit > 0 ? '#e65a28' : BRASS, INK, 2.8);
      disc(ctx, bmp.x, bmp.y, r * 0.56, CREAM, INK, 1.8);
      disc(ctx, bmp.x, bmp.y, r * 0.22, INK);
    }
  }

  // Active Goal Gates
  for (let i = 0; i < players.length; i++) drawGoalGate(ctx, players[i], i);

  // Power-up Tin Token
  drawToken(ctx, token, time, portrait);

  // Puck motion wake dashes (vintage ink/chalk dashes, zero neon blur)
  for (const puck of pucks) {
    const trail = puck.trail;
    for (let i = trail.length - 2; i >= 2; i -= 2) {
      const idx = (puck.head + trail.length - i) % trail.length;
      const strength = 1 - i / trail.length;
      ctx.globalAlpha = strength * (Math.abs(puck.spin) > 0.2 ? 0.52 : 0.3);
      disc(ctx, trail[idx], trail[idx + 1], (DISC - 3) * strength * 0.75, Math.abs(puck.spin) > 0.2 ? '#842b49' : puck.accent);
    }
  }
  ctx.globalAlpha = 1;

  // Tactile Stamped Tin/Wood Mallets
  for (let pi = 0; pi < players.length; pi++) {
    const p = players[pi];
    const { x, y, color, hi, radius, giantTimer, giantMax, curveCharges } = p;
    // Offset shadow
    disc(ctx, x + 2, y + 5, radius + 1.5, '#1e140f3a');
    // Visible Wide Felt ivory skirt when Ember upgraded Wide Felt!
    if (pi === 1 && wideFelt >= 2) {
      disc(ctx, x, y, radius + 3.5, CREAM, INK, 2);
    }
    // Outer espresso ink body + enamel rim
    disc(ctx, x, y, radius, color, INK, 3);
    // Crisp inner enamel cream pinstripe
    disc(ctx, x, y, radius - 6.5, null, hi, 2);
    // Raised center knob (brass-weighted ring when Ember upgraded Lead Core!)
    const knobR = Math.max(12, radius * 0.42);
    disc(ctx, x + 1, y + 2, knobR, '#1b120e44');
    disc(ctx, x, y, knobR, color, pi === 1 && leadCore >= 2 ? BRASS : INK, pi === 1 && leadCore >= 2 ? 3.2 : 2.4);
    if (pi === 1 && leadCore >= 2) {
      disc(ctx, x, y, knobR * 0.45, BRASS, INK, 1.4);
    }
    // Hand-drawn crescent sheen on knob
    ctx.beginPath();
    ctx.arc(x, y, knobR - 4, Math.PI * 1.1, Math.PI * 1.82);
    ctx.strokeStyle = hi;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Big Striker or Shrink countdown arc right around mallet outer rim
    if (giantTimer > 0) {
      const frac = Math.max(0, giantTimer / giantMax);
      ctx.beginPath();
      ctx.arc(x, y, radius + 4.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.strokeStyle = BRASS;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    } else if (p.shrinkTimer > 0) {
      const frac = Math.max(0, p.shrinkTimer / p.shrinkMax);
      ctx.beginPath();
      ctx.arc(x, y, radius + 4.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.strokeStyle = '#c93e22';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Curve Shot charges shown as orbiting plum-and-brass pips around the striker
    if (curveCharges > 0) {
      for (let c = 0; c < curveCharges; c++) {
        const a = time * 4.2 + (c * Math.PI * 2) / curveCharges;
        const px = x + Math.cos(a) * (radius + 6);
        const py = y + Math.sin(a) * (radius + 6);
        disc(ctx, px, py, 4.2, '#842b49', CREAM, 1.5);
      }
    }
  }

  // Serve cue chevrons
  if (serveTime > 0 && pucks.length) {
    const puck = pucks[0];
    disc(ctx, puck.x, puck.y, DISC + 7 + serveTime * 13, null, '#22171266', 1.8);
    ctx.save();
    ctx.translate(puck.x, puck.y);
    ctx.rotate(Math.atan2(serveAngle, serveSide));
    const arrowColor = players[serveSide < 0 ? 0 : 1].color;
    ctx.lineCap = 'round';
    for (const ax of [46, 59]) {
      segment(ctx, ax, -9, ax + 9, 0, arrowColor, 4);
      segment(ctx, ax, 9, ax + 9, 0, arrowColor, 4);
    }
    ctx.restore();
  }

  // Vulcanized vintage pucks (brass clutch halo when Rally Heat >= 10!)
  for (const puck of pucks) {
    if (state.clutch) {
      disc(ctx, puck.x, puck.y, DISC + 6 + Math.sin(time * 18) * 1.5, null, BRASS, 2.6);
    }
    disc(ctx, puck.x + 1.5, puck.y + 3.5, DISC + 1, '#1e140f48');
    // Outer vulcanized rubber body
    disc(ctx, puck.x, puck.y, DISC, '#221814', puck.extra || state.clutch ? BRASS : INK, puck.extra || state.clutch ? 3 : 2.2);
    // Crisp ivory enamel stripe ring
    disc(ctx, puck.x, puck.y, DISC - 4.5, CREAM, INK, 1.4);
    // Last-hitter team stamp center (or spinning swirl if curved!)
    if (Math.abs(puck.spin) > 0.25) {
      ctx.save();
      ctx.translate(puck.x, puck.y);
      ctx.rotate(puck.spinAngle);
      ctx.strokeStyle = '#842b49';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 1.25);
      ctx.stroke();
      disc(ctx, 0, 0, 2.6, '#842b49');
      ctx.restore();
    } else {
      disc(ctx, puck.x, puck.y, 5.2, puck.accent, INK, 1.2);
    }
  }

  // Chalk puffs, sparks & celebratory paper confetti
  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.max);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot || 0);
    ctx.fillStyle = pt.color;
    if (pt.shape === 'rect') {
      ctx.fillRect(-pt.size, -pt.size * 0.55, pt.size * 2, pt.size * 1.1);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
