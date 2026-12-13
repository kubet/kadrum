// Browser and server bundles + the SDK size budget. Runs after `tsc -b`.
import { build } from 'esbuild';
import { copyFile, cp, readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const SDK_BUDGET = 10 * 1024; // gzip -9, see README "Budgets"

const bundles = [
  { in: 'packages/sdk/src/index.ts', out: 'packages/sdk/dist/kadrum.min.js', budget: SDK_BUDGET },
  { in: 'packages/sdk/src/mechanics.ts', out: 'packages/sdk/dist/mechanics.min.js', budget: SDK_BUDGET },
  { in: 'packages/sdk/src/contacts.ts', out: 'packages/sdk/dist/contacts.min.js', budget: SDK_BUDGET },
  { in: 'packages/sdk/src/materials.ts', out: 'packages/sdk/dist/materials.min.js', budget: SDK_BUDGET },
  { in: 'packages/sdk/src/touch.ts', out: 'packages/sdk/dist/touch.min.js', budget: SDK_BUDGET },
  { in: 'packages/host/src/index.ts', out: 'packages/host/dist/kadrum-host.min.js' },
  // Keep the executable a single module; the library still ships as individual modules.
  { in: 'packages/cli/src/bin.ts', out: 'packages/cli/dist/bin.js', node: true, sourcemap: true },
  { in: 'packages/directory/src/client.ts', out: 'packages/directory/dist/client.bundle.js' },
  // Match ./client.js before resolution to client.ts: both modules are served side by side under /assets/.
  { in: 'packages/directory/src/game.ts', out: 'packages/directory/dist/game.bundle.js', external: ['*/client.js'] },
  // The whole directory server in one file: deploys need no package manager or node_modules.
  { in: 'packages/directory/src/bin.ts', out: 'packages/directory/dist/kadrum-directory.mjs', node: true },
];

let failed = false;
for (const b of bundles) {
  await build({
    entryPoints: [b.in],
    outfile: b.out,
    bundle: true,
    sourcemap: b.sourcemap,
    sourcesContent: false,
    minify: !b.node,
    format: 'esm',
    target: b.node ? 'node22' : 'es2022',
    platform: b.node ? 'node' : 'browser',
    external: b.node ? ['playwright-core'] : b.external,
  });
  const body = await readFile(b.out);
  const bytes = body.length;
  const gz = gzipSync(body, { level: 9 }).length;
  const over = b.budget && gz > b.budget;
  if (over) failed = true;
  console.log(`${b.out.padEnd(44)} ${String(bytes).padStart(7)} B  ${String(gz).padStart(6)} B gzip${b.budget ? `  budget ${b.budget} ${over ? 'EXCEEDED' : 'ok'}` : ''}`);
}

await cp('packages/directory/src/brand', 'packages/directory/dist/brand', { recursive: true });
// Single-file types for projects that vendor kadrum.min.js instead of installing the package.
{
  const strip = (s) => s.replace(/^import .*from '\.\/protocol\.js';\n/gm, '').replace(/^export \* from '\.\/protocol\.js';\n/gm, '').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
  const types = [await readFile('packages/sdk/dist/protocol.d.ts', 'utf8'), await readFile('packages/sdk/dist/index.d.ts', 'utf8')].map(strip).join('\n');
  await writeFile('packages/sdk/dist/kadrum.min.d.ts', `// Types for kadrum.min.js (@kadrum/sdk). Keep next to kadrum.min.js.\n${types.trim()}\n`);
}
await copyFile('packages/sdk/dist/kadrum.min.js', 'examples/canvas-game/kadrum.min.js');
// `kadrum new` vendors the SDK; `kadrum skill` ships the agent guide with the CLI.
await copyFile('packages/sdk/dist/kadrum.min.js', 'packages/cli/dist/kadrum.min.js');
await copyFile('packages/sdk/dist/mechanics.min.js', 'packages/cli/dist/mechanics.min.js');
await copyFile('packages/sdk/dist/mechanics.min.js', 'examples/3d-game/mechanics.min.js');
await copyFile('packages/sdk/dist/kadrum.min.js', 'examples/3d-game/kadrum.min.js');
await copyFile('packages/sdk/dist/contacts.min.js', 'examples/3d-game/contacts.min.js');
for (const name of ['kadrum', 'mechanics', 'touch']) {
  await copyFile(`packages/sdk/dist/${name}.min.js`, `examples/touch-game/${name}.min.js`);
}
await rm('packages/cli/dist/skill', { recursive: true, force: true });
await cp('skills/kadrum', 'packages/cli/dist/skill', { recursive: true });
// The runtime checker embeds every build in both hosts.
await copyFile('conformance/independent-host/host.js', 'packages/cli/dist/independent-host.js');
if (failed) process.exit(1);
