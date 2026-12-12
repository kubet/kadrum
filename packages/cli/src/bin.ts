#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { check, type Diagnostic } from './check.js';
import { digest, formatBytes } from './files.js';
import { init } from './init.js';
import { inspect } from './inspect.js';
import { PROFILES } from './profiles.js';
import { makePwa } from './pwa.js';
import { create, SKILL_DIR } from './new.js';
import { publishDirectory, publishVerse } from './publish.js';
import { report, reportMarkdown } from './report.js';
import { run, type RunResult } from './run.js';
import { serve } from './serve.js';
import { shots } from './shots.js';

const HELP = `kadrum <command> [dir] [options]

  inspect [dir]            Detect engine, build, export folder; suggest a recipe
  new <dir>                Create a playable, integrated, installable game   --id --name
  skill [--path]           Print the agent guide (SKILL.md and recipes), or the folder holding it
  init [dir]               Write kadrum.json into an existing project   --id --name --entry --force
  check <dir>              Static checks on an export
                             --profile ${Object.keys(PROFILES).join('|')} (comma-separated)
                             --run          also launch it in headless Chromium (standalone + embedded)
                             --play         with --run: send generic input, expect gameplay-start
                             --url <url>    run against a deployed build instead of serving <dir>
  shots <dir>              Play the export in Chromium at 1280x720 and save up to 3 distinct frames from the first 6 s to
                           screenshots/1.webp..; lists them in kadrum.json "screenshots". Run before \`kadrum pwa\`.
                           [--at 5,60,110] seconds into play (keeps every frame)  [--count n]  [--format png]
  pwa <dir>                Make an export installable and offline: web manifest + icons (if missing),
                           service worker precaching the export (always regenerated), head tags. Run after each build.
  report <dir>             Release report for all profiles   --run
  digest <dir>             Build digest
  serve <dir>              Serve an export with correct MIME types   --port
  publish <dir> --directory <url> [--creator "person's name"] [--token t]   (token also from KADRUM_TOKEN)
  publish <dir> --verse <name> [--registry host:port]

  --json                   Machine-readable output
`;

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    json: { type: 'boolean' },
    profile: { type: 'string' },
    run: { type: 'boolean' },
    path: { type: 'boolean' },
    play: { type: 'boolean' },
    url: { type: 'string' },
    timeout: { type: 'string' },
    id: { type: 'string' },
    name: { type: 'string' },
    entry: { type: 'string' },
    force: { type: 'boolean' },
    port: { type: 'string' },
    verse: { type: 'string' },
    directory: { type: 'string' },
    token: { type: 'string' },
    creator: { type: 'string' },
    registry: { type: 'string' },
    at: { type: 'string' },
    count: { type: 'string' },
    format: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});
const [command, dir = '.'] = positionals;
const print = (v: unknown) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

function format(d: Diagnostic): string {
  const where = d.file ? `${d.file}${d.line ? `:${d.line}` : ''}` : '';
  const head = `${d.severity.padEnd(8)}${d.code.padEnd(26)}${where}${d.profile ? `  [${d.profile}]` : ''}`;
  return [head, `        ${d.message}`, d.evidence ? `        > ${d.evidence}` : '', d.fix ? `        fix: ${d.fix}` : '']
    .filter(Boolean)
    .join('\n');
}

/** Profiles that forbid network judge what the build actually requested, not only what is written in it. */
function networkAtRuntime(external: string[], profiles: string[]): Diagnostic[] {
  if (!external.length) return [];
  const hosts = [...new Set(external.map((u) => new URL(u).host))];
  const strict = profiles.filter((p) => PROFILES[p]?.network === 'forbidden');
  if (!strict.length) {
    return [{ code: 'runtime.external', severity: 'info', message: `Requested ${external.length} URL(s) on other origins: ${hosts.join(', ')}.` }];
  }
  return strict.flatMap((profile) =>
    external.map((u) => ({ code: 'network.forbidden', severity: 'error' as const, profile, message: `Requested ${u} at runtime.`, fix: 'Bundle the resource into the export, or drop this destination.' })),
  );
}

function summary(diagnostics: Diagnostic[]): string {
  const n = (s: string) => diagnostics.filter((d) => d.severity === s).length;
  return `${n('error')} error(s), ${n('warning')} warning(s), ${n('info')} info`;
}

async function main(): Promise<number> {
  if (!command || o.help) return print(HELP), 0;
  const timeoutMs = o.timeout ? Number(o.timeout) : undefined;
  const profiles = (o.profile ?? 'kadrum').split(',').map((s) => s.trim());
  const runtime = async (entry?: string): Promise<RunResult> =>
    run({ dir, play: !!o.play, pwa: profiles.includes('pwa'), ...(entry ? { entry } : {}), ...(o.url ? { url: o.url } : {}), ...(timeoutMs ? { timeoutMs } : {}) });

  switch (command) {
    case 'inspect': {
      const r = await inspect(dir);
      if (o.json) return print(r), 0;
      print(
        [
          `engines:   ${r.engines.map((e) => `${e.name} (${e.evidence})`).join(', ') || 'none detected'}`,
          `bundler:   ${r.bundler?.name ?? 'none'}`,
          `build:     ${r.buildCommand ?? 'none'}`,
          `exports:   ${r.exports.join(', ') || 'none found (build first?)'}`,
          `static:    ${r.staticDir ?? 'unknown'}  (kadrum.json goes here)`,
          `manifest:  ${r.manifest ?? 'missing'}`,
          `sdk:       ${r.sdk ? 'integrated' : 'not integrated'}`,
          `recipe:    ${r.recipe}  (skills/kadrum/recipes/${r.recipe}.md)`,
        ].join('\n'),
      );
      return 0;
    }
    case 'init': {
      const r = await init(dir, { ...(o.id ? { id: o.id } : {}), ...(o.name ? { name: o.name } : {}), ...(o.entry ? { entry: o.entry } : {}), force: !!o.force });
      print(o.json ? r : `wrote ${r.path}`);
      return 0;
    }
    case 'check': {
      const r = await check(dir, profiles);
      const rt = o.run || o.url || o.play ? await runtime(r.manifest?.entry) : null;
      const diagnostics = [...r.diagnostics, ...(rt?.diagnostics ?? []), ...(rt ? networkAtRuntime(rt.external, profiles) : [])];
      const ok = !diagnostics.some((d) => d.severity === 'error');
      if (o.json) return print({ ...r, ok, runtime: rt, diagnostics }), ok ? 0 : 1;
      print(`${r.digest ?? ''}  ${r.files} files, ${formatBytes(r.size.total)} total, ~${formatBytes(r.size.initialEstimate)} initial (estimate)`);
      const ms = (v: number | null) => (v === null ? 'unknown' : `${Math.round(v)} ms`);
      if (rt) {
        print(`@kadrum/host:      hello ${ms(rt.embedded.hello)}, ready ${ms(rt.embedded.ready)}`);
        print(`independent host:  hello ${ms(rt.independent.hello)}, ready ${ms(rt.independent.ready)}`);
        print(`standalone:        load ${ms(rt.standalone.load)}`);
        if (o.play) print(`gameplay-start:    ${ms(rt.embedded.gameplayStart)} (@kadrum/host), ${ms(rt.independent.gameplayStart)} (independent)`);
        if (rt.pwa) {
          const installable = rt.pwa.installable === null ? 'unknown' : rt.pwa.installable ? 'yes' : 'no';
          print(`pwa:               service worker ${rt.pwa.serviceWorker ? 'active' : 'none'}, installable ${installable}, offline load ${ms(rt.pwa.offlineLoad)}`);
        }
      }
      print('');
      // Group repeats of one code in one file: show two, count the rest. --json keeps everything.
      const groups = new Map<string, Diagnostic[]>();
      for (const d of diagnostics) groups.set(`${d.code}\0${d.file ?? ''}\0${d.profile ?? ''}`, [...(groups.get(`${d.code}\0${d.file ?? ''}\0${d.profile ?? ''}`) ?? []), d]);
      for (const g of groups.values()) {
        for (const d of g.slice(0, 2)) print(format(d) + '\n');
        if (g.length > 2) print(`        … ${g.length - 2} more ${g[0]!.code} in ${g[0]!.file ?? 'this build'} (see --json)\n`);
      }
      print(`${ok ? 'PASS' : 'FAIL'}  ${summary(diagnostics)}  [profile: ${profiles.join(', ')}]`);
      return ok ? 0 : 1;
    }
    case 'report': {
      const base = await check(dir, ['web']);
      const r = await report(dir, o.run ? await runtime(base.manifest?.entry) : null);
      print(o.json ? r : reportMarkdown(r));
      return r.unresolved.length ? 1 : 0;
    }
    case 'new': {
      if (!positionals[1]) throw new Error('Usage: kadrum new <dir> [--id my-game] [--name "My Game"]');
      const r = await create(dir, { ...(o.id ? { id: o.id } : {}), ...(o.name ? { name: o.name } : {}) });
      if (o.json) return print(r), 0;
      print(`created ${r.name} (${r.id}) in ${r.dir}\n        ${r.files.join(' ')}\n\nnext    kadrum check ${r.dir} --profile kadrum,pwa --run --play\n        kadrum serve ${r.dir}   then open http://127.0.0.1:8080/`);
      return 0;
    }
    case 'skill': {
      if (o.path) return print(SKILL_DIR), 0;
      const { readdir, readFile } = await import('node:fs/promises');
      const { join } = await import('node:path');
      const parts = [await readFile(join(SKILL_DIR, 'SKILL.md'), 'utf8')];
      for (const sub of ['recipes', 'engines']) {
        for (const f of (await readdir(join(SKILL_DIR, sub)).catch(() => [])).sort()) {
          parts.push(`\n---\n<!-- ${sub}/${f} -->\n${await readFile(join(SKILL_DIR, sub, f), 'utf8')}`);
        }
      }
      print(parts.join(''));
      return 0;
    }
    case 'pwa': {
      const r = await makePwa(dir);
      if (o.json) return print(r), 0;
      print(`wrote   ${r.written.join(', ')}`);
      if (r.kept.length) print(`kept    ${r.kept.join(', ')}`);
      print(`precache ${r.precached.files} files, ${formatBytes(r.precached.bytes)} (store screenshots are not cached)\nnext    kadrum check ${dir} --profile kadrum,pwa --run --play`);
      return 0;
    }
    case 'shots': {
      const at = o.at?.split(',').map((x) => Number(x.trim()) * 1000);
      if (at?.some((t) => !Number.isFinite(t) || t < 0)) throw new Error('--at takes seconds into play, e.g. --at 5,60,110');
      if (o.format && o.format !== 'webp' && o.format !== 'png') throw new Error('--format is webp or png');
      const r = await shots(dir, {
        ...(timeoutMs ? { timeoutMs } : {}),
        ...(at ? { at } : {}),
        ...(o.count ? { count: Number(o.count) } : {}),
        ...(o.format ? { format: o.format as 'webp' | 'png' } : {}),
      });
      if (o.json) return print(r), 0;
      print(`wrote   ${r.files.join(', ')}${r.skipped ? `  (${r.skipped} near-identical frame${r.skipped === 1 ? '' : 's'} skipped)` : ''}`);
      print('updated kadrum.json "screenshots"');
      if (!r.gameplayStart) print('note    generic input did not reach gameplay-start: look at the screenshots before publishing.');
      else if (!o.at && r.files.length < 3) print('note    the game looked the same for 12 s under generic input: try --at with later moments, e.g. --at 5,60,110.');
      print(`next    kadrum pwa ${dir}   (installable games: kadrum.json changed, so sw.js is stale)\n        kadrum check ${dir} --profile kadrum,pwa --run --play`);
      return 0;
    }
    case 'digest':
      print(await digest(dir));
      return 0;
    case 'serve': {
      const s = await serve(dir, o.port ? Number(o.port) : 8080);
      print(`serving ${dir} at ${s.url}`);
      return new Promise(() => {});
    }
    case 'publish': {
      if (o.directory) {
        const token = o.token ?? process.env.KADRUM_TOKEN;
        const r = await publishDirectory(dir, { url: o.directory, ...(token ? { token } : {}), ...(o.creator ? { creator: o.creator } : {}) });
        if (r.keyCreated) process.stderr.write('created publishing key ~/.kadrum/key.pem: back it up, it is the only proof you own this name\n');
        print(o.json ? r : `published ${r.address}\n          ${r.digest}\n          ${r.url}`);
        return 0;
      }
      if (!o.verse) throw new Error('publish needs --directory <url> or --verse <app-name>.');
      const r = await publishVerse(dir, { name: o.verse, ...(o.registry ? { registry: o.registry } : {}) });
      print(o.json ? r : `published ${r.id} ${r.version} (${r.digest}) at ${r.address}`);
      return 0;
    }
    default:
      print(HELP);
      return 2;
  }
}

main().then(
  (code) => process.exit(code),
  (e: Error) => {
    console.error(`kadrum: ${e.message}`);
    process.exit(2);
  },
);
