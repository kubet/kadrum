#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { check, type Diagnostic } from './check.js';
import { digest, formatBytes } from './files.js';
import { init } from './init.js';
import { inspect } from './inspect.js';
import { PROFILES } from './profiles.js';
import { publishVerse } from './publish.js';
import { report, reportMarkdown } from './report.js';
import { run, type RunResult } from './run.js';
import { serve } from './serve.js';

const HELP = `kadrum <command> [dir] [options]

  inspect [dir]            Detect engine, build, export folder; suggest a recipe
  init [dir]               Write kadrum.json        --id --name --entry --force
  check <dir>              Static checks on an export
                             --profile ${Object.keys(PROFILES).join('|')} (comma-separated)
                             --run          also launch it in headless Chromium (standalone + embedded)
                             --url <url>    run against a deployed build instead of serving <dir>
  report <dir>             Release report for all profiles   --run
  digest <dir>             Build digest
  serve <dir>              Serve an export with correct MIME types   --port
  publish <dir> --verse <name> [--registry host:port]

  --json                   Machine-readable output
`;

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    json: { type: 'boolean' },
    profile: { type: 'string' },
    run: { type: 'boolean' },
    url: { type: 'string' },
    timeout: { type: 'string' },
    id: { type: 'string' },
    name: { type: 'string' },
    entry: { type: 'string' },
    force: { type: 'boolean' },
    port: { type: 'string' },
    verse: { type: 'string' },
    registry: { type: 'string' },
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

function summary(diagnostics: Diagnostic[]): string {
  const n = (s: string) => diagnostics.filter((d) => d.severity === s).length;
  return `${n('error')} error(s), ${n('warning')} warning(s), ${n('info')} info`;
}

async function main(): Promise<number> {
  if (!command || o.help) return print(HELP), 0;
  const timeoutMs = o.timeout ? Number(o.timeout) : undefined;
  const runtime = async (entry?: string): Promise<RunResult> =>
    run({ dir, ...(entry ? { entry } : {}), ...(o.url ? { url: o.url } : {}), ...(timeoutMs ? { timeoutMs } : {}) });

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
      const profiles = (o.profile ?? 'kadrum').split(',').map((s) => s.trim());
      const r = await check(dir, profiles);
      const rt = o.run || o.url ? await runtime(r.manifest?.entry) : null;
      const diagnostics = [...r.diagnostics, ...(rt?.diagnostics ?? [])];
      const ok = !diagnostics.some((d) => d.severity === 'error');
      if (o.json) return print({ ...r, ok, runtime: rt, diagnostics }), ok ? 0 : 1;
      print(`${r.digest ?? ''}  ${r.files} files, ${formatBytes(r.size.total)} total, ~${formatBytes(r.size.initialEstimate)} initial (estimate)`);
      const ms = (v: number | null) => (v === null ? 'unknown' : `${Math.round(v)} ms`);
      if (rt) print(`embedded: hello ${ms(rt.embedded.hello)}, ready ${ms(rt.embedded.ready)} · standalone load ${ms(rt.standalone.load)}`);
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
    case 'digest':
      print(await digest(dir));
      return 0;
    case 'serve': {
      const s = await serve(dir, o.port ? Number(o.port) : 8080);
      print(`serving ${dir} at ${s.url}`);
      return new Promise(() => {});
    }
    case 'publish': {
      if (!o.verse) throw new Error('publish needs --verse <app-name>. Verse is the only publish target so far.');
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
