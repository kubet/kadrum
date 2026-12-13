#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { assets } from './assets.js';
import { check, networkAtRuntime, type CheckResult, type Diagnostic } from './check.js';
import { digest, formatBytes } from './files.js';
import { init } from './init.js';
import { inspect } from './inspect.js';
import { create, SKILL_DIR } from './new.js';
import { PROFILES } from './profiles.js';
import { publishDirectory, publishVerse } from './publish.js';
import { makePwa } from './pwa.js';
import { releaseReport, reportMarkdown } from './report.js';
import { run } from './run.js';
import { serve } from './serve.js';
import { routes, shots } from './shots.js';

function help(command?: string): string {
  const timeout = '    --timeout <ms>         Wait for startup (default 15000)';
  const runtime = `    --run                  Test standalone and in both hosts${command === 'report' ? ' plus offline' : '; add profile pwa for offline'}
    --play                 Also send input and check gameplay-start (implies --run)
    --url <url>            Run against a deployed build instead of serving the export
${timeout}`;
  const commands = [
    `new <dir>                Create a playable offline game   --id <id> --name "My Game"
    --template canvas|3d   Canvas (default) or a third-person sailing game`,
    'inspect [dir]            Find the engine, build command, export and guide section',
    'skill [--path]           Print the guide and recipes, or their installed folder',
    'init [dir]               Write kadrum.json into an existing project   --id --name --entry --force',
    'assets <config.json>     Pack local originals and record provenance   --output <dir>',
    `check [dir]              Check an export; default profile: kadrum
    --profile <list>       Comma-separated: ${Object.keys(PROFILES).join(', ')}
${runtime}`,
    `shots [dir]              Capture 1280×720 covers and update kadrum.json before pwa
    --at 5,1.5,60          Seconds in file order (up to 6 for listings, cover first); or --count 1..6 for distinct frames
    --input <sequence>     Timed actions after start: 0:down:640:360,0.5:move:800:360,1:up,2:press:Space
                           Hold keys together: 0:keydown:KeyW,0:keydown:ArrowRight,1:keyup:ArrowRight,2:keyup:KeyW
    --save-to <dir>        Also save frames and listing order to a matching static source folder
    --output <dir>         Write previews only; no six-frame limit on --at. Leaves listing and covers alone
    --viewport 844x390     Preview width x height in pixels (requires --output)
    --touch                Tap to start; add seconds:touchstart:id:x:y, touchmove:id:x:y or touchend:id
                           e.g. --input 0:touchstart:1:60:300,0.2:touchstart:2:700:300,0.3:touchend:2,1:touchend:1
    --perf                 Replay through the last shot in real time; report frame ms and WebGL draws
    --route <file.json>    Named segments, viewports, phase sheets and budgets (requires --perf and --output)
    --format webp|png      Default: webp
${timeout}`,
    `pwa [dir]                Add missing icons, manifest and head tags; refresh sw.js after edits
    --refresh-icons        Replace the four standard PNG icons from icon.svg`,
    `report [dir]             Compare all profiles${command ? `\n${runtime}` : '   --run --play'}`,
    'digest <dir>             Build digest',
    'serve <dir>              Serve an export with correct MIME types   --port',
    `publish <dir> --directory <url> [--creator "person's name"] [--token t]   (token also from KADRUM_TOKEN)`,
    'publish <dir> --verse <name> [--registry host:port]',
  ];
  const json = '    --json                 Machine-readable output';
  if (!command) return `kadrum <command> [dir] [options]\n\n  ${commands.join('\n  ')}\n\n${json}`;
  const usage = commands.filter(line => line.startsWith(`${command} `));
  if (!usage.length) throw new Error(`Unknown command "${command}". Run kadrum --help.`);
  const lines = usage.map(line => `kadrum ${line}`);
  if (!['skill', 'digest', 'serve'].includes(command)) lines.push(json);
  return lines.join('\n');
}

const args = () => parseArgs({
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
    template: { type: 'string' },
    entry: { type: 'string' },
    force: { type: 'boolean' },
    port: { type: 'string' },
    verse: { type: 'string' },
    directory: { type: 'string' },
    token: { type: 'string' },
    creator: { type: 'string' },
    registry: { type: 'string' },
    at: { type: 'string' },
    input: { type: 'string' },
    'save-to': { type: 'string' },
    output: { type: 'string' },
    viewport: { type: 'string' },
    touch: { type: 'boolean' },
    perf: { type: 'boolean' },
    route: { type: 'string' },
    'refresh-icons': { type: 'boolean' },
    count: { type: 'string' },
    format: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});
const print = (v: unknown) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

function format(d: Diagnostic): string {
  const where = d.file ? ` ${d.file}${d.line ? `:${d.line}` : ''}` : '';
  const head = `${d.severity} ${d.code}${where}${d.profile ? ` [${d.profile}]` : ''}: ${d.message}`;
  return [head, d.evidence && `  > ${d.evidence}`, d.fix && `  fix: ${d.fix}`].filter(Boolean).join('\n');
}

function summary(diagnostics: Diagnostic[]): string {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const d of diagnostics) counts[d.severity]++;
  return Object.entries(counts).filter(([, n]) => n).map(([s, n]) => `${n} ${s}${n === 1 || s === 'info' ? '' : 's'}`).join(', ');
}

async function main(): Promise<number> {
  const { values: o, positionals } = args();
  const [command, dir = '.'] = positionals;
  if (!command || o.help) return print(help(command)), 0;
  if (positionals.length > 2) throw new Error(`Unexpected argument "${positionals[2]}". Pass one export folder.`);
  const timeoutMs = Number(o.timeout ?? 15000);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error('--timeout must be a positive integer in milliseconds.');
  if (o.url !== undefined && (!URL.canParse(o.url) || !/^https?:\/\//i.test(o.url))) throw new Error('--url needs an HTTP or HTTPS URL.');
  const target = /^[\w./-]+$/.test(dir) ? dir : `'${dir.replaceAll("'", "'\\''")}'`;
  const verify = `kadrum check ${target} --profile kadrum,pwa --run --play`;
  const names = { ...(o.id !== undefined && { id: o.id }), ...(o.name !== undefined && { name: o.name }) };
  const runtime = async (result: CheckResult) => {
    if (!o.url && !o.run && !o.play) return null;
    if (!o.url && result.diagnostics.some((d) => d.code === 'export.missing' || d.code === 'entry.missing')) return null;
    const entry = result.manifest?.entry;
    return run({ dir, timeoutMs, play: !!o.play, pwa: result.profiles.includes('pwa'), ...(entry && { entry }), ...(o.url && { url: o.url }) });
  };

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
          `recipe:    ${r.recipe} (run kadrum skill, see recipes/${r.recipe}.md)`,
        ].join('\n'),
      );
      return 0;
    }
    case 'init': {
      const r = await init(dir, { ...names, ...(o.entry !== undefined && { entry: o.entry }), force: !!o.force });
      print(o.json ? r : `wrote ${r.path}`);
      return 0;
    }
    case 'report':
    case 'check': {
      const profiles = command === 'report' ? Object.keys(PROFILES) : [...new Set((o.profile ?? 'kadrum').split(',').map((s) => s.trim()))];
      const r = await check(dir, profiles);
      const rt = await runtime(r);
      if (command === 'report') {
        const result = releaseReport(r, rt);
        print(o.json ? result : reportMarkdown(result));
        return result.unresolved.length ? 1 : 0;
      }
      const diagnostics = r.diagnostics;
      if (rt) diagnostics.push(...rt.diagnostics, ...networkAtRuntime(rt.external, profiles));
      const ok = !diagnostics.some((d) => d.severity === 'error');
      if (o.json) return print({ ...r, ok, runtime: rt, diagnostics }), ok ? 0 : 1;
      if (r.digest) print(`${r.files} files, ${r.size.total} B total, ${r.size.initialEstimate} B initial estimate${r.size.install ? `, ${r.size.install.listing} B listing` : ''}  ${r.digest}`);
      const ms = (v: number | null) => (v === null ? 'unknown' : `${Math.round(v)} ms`);
      if (rt) {
        print(`@kadrum/host:      hello ${ms(rt.embedded.hello)}, ready ${ms(rt.embedded.ready)}`);
        print(`independent host:  hello ${ms(rt.independent.hello)}, ready ${ms(rt.independent.ready)}`);
        print(`standalone:        load ${ms(rt.standalone.load)}`);
        for (const [label, probe] of [['host', rt.embedded], ['independent', rt.independent], ['standalone', rt.standalone]] as const) {
          const t = probe.firstPlay;
          if (t) print(`${label} first play: ${t.bytes} B through ${t.boundary} incl. install; ${t.requestedBytes} B requested (${t.workerBytes} B worker, uncompressed)`);
        }
        if (o.play) print(`gameplay-start:    ${ms(rt.embedded.gameplayStart)} (@kadrum/host), ${ms(rt.independent.gameplayStart)} (independent)`);
        if (rt.pwa) {
          const installable = rt.pwa.installable === null ? 'unknown' : rt.pwa.installable ? 'yes' : 'no';
          print(`pwa:               service worker ${rt.pwa.serviceWorker ? 'active' : 'none'}, installable ${installable}, offline load ${ms(rt.pwa.offlineLoad)}`);
          if (rt.pwa.availableOffline !== undefined) print(`all groups offline: ${rt.pwa.availableOffline ? 'yes' : 'no'}`);
        }
      }
      // Group repeats of one code in one file: show two, count the rest. --json keeps everything.
      const groups = new Map<string, number>();
      let hidden = 0;
      for (const d of diagnostics) {
        const key = `${d.code}\0${d.file ?? ''}\0${d.profile ?? ''}`;
        const count = groups.get(key) ?? 0;
        if (count < 2) print(format(d));
        else hidden++;
        groups.set(key, count + 1);
      }
      if (hidden) print(`… ${hidden} more findings (see --json)`);
      print(`${ok ? 'PASS' : 'FAIL'}  [${profiles.join(', ')}]${diagnostics.length ? `  ${summary(diagnostics)}` : ''}`);
      return ok ? 0 : 1;
    }
    case 'new': {
      if (!positionals[1]) throw new Error('Usage: kadrum new <dir> [--template canvas|3d] [--id my-game] [--name "My Game"]');
      const template = o.template ?? 'canvas';
      if (template !== 'canvas' && template !== '3d') throw new Error('--template must be canvas or 3d.');
      const r = await create(dir, { ...names, template });
      if (o.json) return print(r), 0;
      print(`Created ${r.name} (${r.id}) in ${r.dir}. Edit game.js, then run:\n  kadrum pwa ${target}\n  ${verify}\n  kadrum serve ${target}`);
      return 0;
    }
    case 'skill': {
      if (o.path) return print(SKILL_DIR), 0;
      const parts = [await readFile(join(SKILL_DIR, 'SKILL.md'), 'utf8')];
      for (const sub of ['recipes', 'engines']) {
        for (const f of (await readdir(join(SKILL_DIR, sub))).sort()) {
          parts.push(`\n---\n<!-- ${sub}/${f} -->\n${await readFile(join(SKILL_DIR, sub, f), 'utf8')}`);
        }
      }
      print(parts.join(''));
      return 0;
    }
    case 'assets': {
      if (!positionals[1] || !o.output) throw new Error('Usage: kadrum assets <config.json> --output <dir>');
      const result = await assets(dir, o.output);
      print(o.json ? result : `wrote   ${result.files.join(', ')}`);
      return 0;
    }
    case 'pwa': {
      const r = await makePwa(dir, { refreshIcons: !!o['refresh-icons'] });
      if (o.json) return print(r), r.errors.length ? 1 : 0;
      if (r.written.length) print(`wrote   ${r.written.join(', ')}`);
      if (r.kept.length) print(`kept    ${r.kept.join(', ')}`);
      print(`precache ${r.precached.files} files, ${formatBytes(r.precached.bytes)} (excludes listing screenshots)`);
      print(`${r.size.initial} B initial including worker, ${r.size.total} B total including ${r.size.listing} B listing`);
      for (const error of r.errors) print(`${error.code}: ${error.message}`);
      print(`next    ${verify}`);
      return r.errors.length ? 1 : 0;
    }
    case 'shots': {
      if (o.route !== undefined) {
        if (!o.perf || !o.output || Object.keys(o).some(k => !['route', 'perf', 'output', 'timeout', 'json'].includes(k))) {
          throw new Error('Use shots --perf --route <file.json> --output <dir> [--timeout ms] [--json]. Put input and viewport options in the route.');
        }
        const result = await routes(dir, o.route, o.output, timeoutMs);
        if (o.json) print(result);
        else {
          print(`wrote   ${result.files.join(', ')}`);
          for (const run of result.runs) for (const segment of run.segments) {
            for (const failure of segment.failures) print(`${run.device} / ${segment.name}: ${failure}`);
          }
          print(result.ok ? 'PASS' : 'FAIL');
        }
        return result.ok ? 0 : 1;
      }
      const at = o.at?.split(',').map((x) => x.trim() ? Number(x) * 1000 : NaN);
      if (o.format !== undefined && o.format !== 'webp' && o.format !== 'png') throw new Error('--format is webp or png');
      const r = await shots(dir, {
        timeoutMs,
        ...(at && { at }),
        ...(o.input !== undefined && { input: o.input }),
        ...(o['save-to'] !== undefined && { saveTo: o['save-to'] }),
        ...(o.output !== undefined && { output: o.output }),
        ...(o.viewport !== undefined && { viewport: o.viewport }),
        ...(o.touch && { touch: true }),
        ...(o.perf && { perf: true }),
        ...(o.count !== undefined && { count: Number(o.count) }),
        ...(o.format && { format: o.format }),
      });
      if (o.json) return print(r), 0;
      print(`wrote   ${r.files.join(', ')}${r.skipped ? `  (${r.skipped} near-identical frame${r.skipped === 1 ? '' : 's'} skipped)` : ''}`);
      if (r.perf) {
        const { viewport, touch, durationMs, intervals, over33ms, frameMs, drawCalls } = r.perf;
        print(`replay  ${viewport}${touch ? ' touch' : ''}, ${durationMs / 1000}s real time`);
        if (frameMs && drawCalls) {
          print(`frames  ${intervals} intervals, ${over33ms} over 33.33 ms; p50/p95/max ${frameMs.p50}/${frameMs.p95}/${frameMs.max} ms`);
          print(`WebGL   p50/p95/max ${drawCalls.p50}/${drawCalls.p95}/${drawCalls.max} draw calls per interval`);
        } else print('note    No complete animation intervals. Try a later --at time.');
      }
      if (!o.output) print('updated kadrum.json "screenshots"');
      if (o['save-to']) print(`saved   frames and listing in ${o['save-to']} for future builds`);
      if (!r.gameplayStart) print('note    generic input did not reach gameplay-start: look at the screenshots before publishing.');
      if (r.stopped) print(`note    ${r.stopped}`);
      else if (r.skipped) print('note    Use --at with --input to pick moments during play.');
      if (!o.output) print(`next    Review the frames. The first is the cover. Then run:\n        kadrum pwa ${target}\n        ${verify}`);
      return 0;
    }
    case 'digest': {
      print(await digest(dir));
      return 0;
    }
    case 'serve': {
      const s = await serve(dir, o.port ? Number(o.port) : 8080);
      print(`serving ${dir} at ${s.url}`);
      return 0;
    }
    case 'publish': {
      if (o.directory && o.verse) throw new Error('Choose one publishing target: --directory or --verse.');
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
      throw new Error(`Unknown command "${command}". Run kadrum --help.`);
  }
}

main().then(
  (code) => { process.exitCode = code; },
  (e: Error) => {
    console.error(`kadrum: ${e.message}`);
    process.exitCode = 2;
  },
);
