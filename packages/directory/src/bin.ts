#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { addCreation, startDirectory } from './server.js';
import { Store } from './store.js';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    data: { type: 'string', default: './directory-data' },
    port: { type: 'string', default: '4000' },
    'game-port': { type: 'string', default: '4001' },
    host: { type: 'string', default: '127.0.0.1' },
    'game-origin': { type: 'string' },
    creator: { type: 'string' },
    name: { type: 'string' },
  },
});
const [command, target] = positionals;

if (command === 'serve') {
  const d = await startDirectory({
    dataDir: o.data!,
    port: Number(o.port),
    gamePort: Number(o['game-port']),
    host: o.host!,
    ...((o['game-origin'] ?? process.env.KADRUM_GAME_ORIGIN) ? { gameOrigin: (o['game-origin'] ?? process.env.KADRUM_GAME_ORIGIN)! } : {}),
    ...(process.env.KADRUM_ADMIN_TOKEN ? { adminToken: process.env.KADRUM_ADMIN_TOKEN } : {}),
  });
  console.log(`directory ${d.url}\ngames     ${d.gameUrl}`);
} else if (command === 'add' && target) {
  const store = new Store(o.data!);
  await store.load();
  const input = /^https?:\/\//.test(target) ? { url: target } : { dir: target };
  const { creation } = await addCreation(store, { ...input, ...(o.creator ? { creator: o.creator } : {}), ...(o.name ? { name: o.name } : {}) });
  console.log(`added ${creation.id} (${creation.kind}${creation.releases.length ? `, ${creation.releases.length} release(s)` : ''})`);
} else {
  console.log(`kadrum-directory serve [--data dir] [--port 4000] [--game-port 4001] [--host 0.0.0.0]
                        [--game-origin https://play.example.com]   (or KADRUM_GAME_ORIGIN; KADRUM_ADMIN_TOKEN locks uploads)
kadrum-directory add <export-dir | https-url> [--creator name] [--name title] [--data dir]`);
  process.exit(command ? 2 : 0);
}
