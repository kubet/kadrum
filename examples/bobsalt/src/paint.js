// Seeded brushes for the island's texture sheets.
export function paint(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  let seed = 1983;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function path(points) {
    ctx.beginPath(); ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i+1]);
  }
  function poly(color, ...points) {
    path(points); ctx.fillStyle = color; ctx.fill();
  }
  function line(color, weight, ...points) {
    path(points); ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.stroke();
  }
  function dot(color, x, y, rx, ry = rx, angle = 0) {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2); ctx.fill();
  }
  function fade(x, y, x1, y1, ...colors) {
    const grad = ctx.createLinearGradient(x,y,x1,y1);
    colors.forEach((c,i) => grad.addColorStop(i / (colors.length - 1), c));
    return grad;
  }
  return { canvas, ctx, rand, poly, line, dot, fade };
}
