// Browser bundles + the SDK size budget. Runs after `tsc -b`.
import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const SDK_BUDGET = 10 * 1024; // gzip -9, see README "Budgets"

const bundles = [
  { in: 'packages/sdk/src/index.ts', out: 'packages/sdk/dist/kadrum.min.js', budget: SDK_BUDGET },
  { in: 'packages/host/src/index.ts', out: 'packages/host/dist/kadrum-host.min.js' },
  { in: 'packages/directory/src/client.ts', out: 'packages/directory/dist/client.bundle.js' },
];

let failed = false;
for (const b of bundles) {
  const r = await build({ entryPoints: [b.in], outfile: b.out, bundle: true, minify: true, format: 'esm', target: 'es2022', write: true, metafile: true });
  const bytes = Object.values(r.metafile.outputs)[0].bytes;
  const { readFile } = await import('node:fs/promises');
  const gz = gzipSync(await readFile(b.out), { level: 9 }).length;
  const over = b.budget && gz > b.budget;
  if (over) failed = true;
  console.log(`${b.out.padEnd(44)} ${String(bytes).padStart(7)} B  ${String(gz).padStart(6)} B gzip${b.budget ? `  budget ${b.budget} ${over ? 'EXCEEDED' : 'ok'}` : ''}`);
}

await copyFile('packages/sdk/dist/kadrum.min.js', 'examples/canvas-game/kadrum.min.js');
if (failed) process.exit(1);
