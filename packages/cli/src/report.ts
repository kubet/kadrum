import { check, type CheckResult, type Diagnostic } from './check.js';
import { formatBytes } from './files.js';
import { PROFILES } from './profiles.js';
import type { RunResult } from './run.js';

export interface Report {
  build: { id: string | null; version: string | null; digest: string | null; files: number; total: number; initialEstimate: number };
  protocol: number | null;
  multiplayerCompat: string | null;
  sdk: boolean;
  compatibility: { profile: string; ok: boolean; errors: number; warnings: number }[];
  runtime: RunResult | null;
  unresolved: Diagnostic[];
  requires: string[];
}

/** Release report: build identity, per-profile compatibility, startup measurements, unresolved requirements. */
export async function report(dir: string, runtime: RunResult | null = null): Promise<Report> {
  const results: CheckResult[] = [];
  for (const name of Object.keys(PROFILES)) results.push(await check(dir, [name]));
  const base = results[0]!;
  const m = base.manifest;
  const unresolved = new Map<string, Diagnostic>();
  for (const r of results) for (const d of r.diagnostics) if (d.severity === 'error') unresolved.set(`${d.code}\0${d.message}`, d);
  for (const d of runtime?.diagnostics ?? []) if (d.severity === 'error') unresolved.set(`${d.code}\0${d.message}`, d);
  return {
    build: { id: m?.id ?? null, version: m?.version ?? null, digest: base.digest, files: base.files, total: base.size.total, initialEstimate: base.size.initialEstimate },
    protocol: m?.kadrum ?? null,
    multiplayerCompat: m?.multiplayer?.compat ?? null,
    sdk: base.sdk,
    compatibility: results.map((r) => ({
      profile: r.profiles[0]!,
      ok: r.ok,
      errors: r.diagnostics.filter((d) => d.severity === 'error').length,
      warnings: r.diagnostics.filter((d) => d.severity === 'warning').length,
    })),
    runtime,
    unresolved: [...unresolved.values()],
    requires: m?.capabilities?.required ?? [],
  };
}

const ms = (v: number | null | undefined) => (v == null ? 'unknown' : `${Math.round(v)} ms`);

export function reportMarkdown(r: Report): string {
  const b = r.build;
  const lines = [
    `# Release report: ${b.id ?? '(no manifest)'} ${b.version ?? ''}`.trimEnd(),
    '',
    `- Build: \`${b.digest}\``,
    `- Files: ${b.files}, ${formatBytes(b.total)} total, ~${formatBytes(b.initialEstimate)} initial (static estimate)`,
    `- Protocol: ${r.protocol ?? 'none'} · Multiplayer compat: ${r.multiplayerCompat ?? 'n/a'} · SDK: ${r.sdk ? 'yes' : 'no'}`,
    `- Requires: ${r.requires.length ? r.requires.join(', ') : 'nothing'}`,
    '',
    '| Profile | Result | Errors | Warnings |',
    '|---|---|---:|---:|',
    ...r.compatibility.map((c) => `| ${c.profile} | ${c.ok ? 'pass' : 'fail'} | ${c.errors} | ${c.warnings} |`),
    '',
  ];
  if (r.runtime) {
    const e = r.runtime.embedded;
    lines.push(
      '## Startup (one run, local headless Chromium)',
      '',
      `- @kadrum/host: hello ${ms(e.hello)}, ready ${ms(e.ready)}, gameplay start ${ms(e.gameplayStart)}`,
      `- Independent host: hello ${ms(r.runtime.independent.hello)}, ready ${ms(r.runtime.independent.ready)}`,
      `- Standalone: load ${ms(r.runtime.standalone.load)}`,
      '',
    );
  } else {
    lines.push('Startup: not measured (run with `--run`).', '');
  }
  lines.push('## Unresolved', '');
  if (!r.unresolved.length) lines.push('None.');
  for (const d of r.unresolved) lines.push(`- \`${d.code}\`${d.profile ? ` (${d.profile})` : ''}${d.file ? ` ${d.file}${d.line ? `:${d.line}` : ''}` : ''}: ${d.message}`);
  return lines.join('\n') + '\n';
}
