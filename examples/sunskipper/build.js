import { build } from 'esbuild';
import { copyFileSync as copy, cpSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('public', 'dist', { recursive: true });
copy('node_modules/three/LICENSE', 'dist/three-license.txt');
await build({ entryPoints: ['src/game.js'], outfile: 'dist/game.js', external: ['./kadrum.min.js'],
  format: 'esm', bundle: true, minify: true, legalComments: 'none', target: 'es2020' });
