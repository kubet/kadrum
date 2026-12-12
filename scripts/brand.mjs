// Repaint the checked-in icons and preview after changing the paths or stone.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lettering, mark, ochre, rock } from '../packages/directory/src/brand.ts';

const out = fileURLToPath(new URL('../packages/directory/src/brand/', import.meta.url));
const stone = execFileSync('dwebp', [out + 'basalt.webp', '-quiet', '-o', '-'], { maxBuffer: 8 << 20 }).toString('base64');
function png(name, w, h, drawing) {
  const input = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" color="${ochre}">
  <defs>
    <radialGradient id="light" cx="24%" cy="8%" r="97%">
      <stop stop-color="#ff8628" stop-opacity=".32"/><stop offset=".62" stop-color="#bc5019" stop-opacity=".09"/>
      <stop offset="1" stop-color="#0a0604" stop-opacity=".76"/>
    </radialGradient>
    <image id="stone" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/png;base64,${stone}"/>
    <g id="cut">${drawing}</g>
  </defs>
  <rect width="100%" height="100%" fill="${rock}"/><use xlink:href="#stone"/>
  <rect width="100%" height="100%" fill="url(#light)"/>
  <use xlink:href="#cut" color="#120b07" y="${h * .011}"/>
  <use xlink:href="#cut" color="#ffe7a7" y="${h * -.005}"/>
  <use xlink:href="#cut"/><use xlink:href="#stone" opacity=".15"/></svg>`;
  execFileSync('rsvg-convert', ['-o', out + name + '.png'], { input });
}
for (const size of [192, 512]) png(`icon-${size}`, size, size, `<svg x="14%" y="14%" width="72%" height="72%">${mark}</svg>`);
png('preview', 1200, 630, `<svg x="130" y="195" width="240" height="240">${mark}</svg>
  <svg x="420" y="238" width="650" height="154" color="#fff3d8">${lettering}</svg>`);
// Link previews ship as JPEG: the stone photo is ~1 MB as PNG.
execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '84', out + 'preview.png', '--out', out + 'preview.jpg']);
execFileSync('rm', [out + 'preview.png']);
