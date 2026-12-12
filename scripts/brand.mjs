// Run with Node 22.18+ and librsvg when changing the carved paths. Normal builds use the checked-in PNGs.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lettering, mark, ochre, rock } from '../packages/directory/src/brand.ts';

const out = fileURLToPath(new URL('../packages/directory/src/brand/', import.meta.url));
mkdirSync(out, { recursive: true });
function png(name, w, h, drawing) {
  const input = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" color="${ochre}"><rect width="100%" height="100%" fill="${rock}"/>${drawing}</svg>`;
  execFileSync('rsvg-convert', ['-o', out + name + '.png'], { input });
}
for (const size of [192, 512]) png(`icon-${size}`, size, size, `<svg x="14%" y="14%" width="72%" height="72%">${mark}</svg>`);
png('preview', 1200, 630, `<svg x="130" y="195" width="240" height="240">${mark}</svg>
  <svg x="420" y="238" width="650" height="154" color="#f5ecdb">${lettering}</svg>`);
