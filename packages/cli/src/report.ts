import { check, networkAtRuntime, type CheckResult, type Diagnostic } from './check.js';
import { PROFILES } from './profiles.js';
import type { RunResult } from './run.js';

export interface Report {
  build: { id: string | null; version: string | null; digest: string | null; files: number } & CheckResult['size'];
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
  return releaseReport(await check(dir, Object.keys(PROFILES)), runtime);
}

export function releaseReport(base: CheckResult, runtime: RunResult | null): Report {
  const m = base.manifest;
  const unresolved = new Map<string, Diagnostic>();
  const record = (d: Diagnostic) => unresolved.set(`${d.code}\0${d.message}`, d);
  const compatibility = base.profiles.map((profile) => {
    let errors = 0, warnings = 0;
    for (const d of base.diagnostics) {
      if (d.profile && d.profile !== profile) continue;
      if (d.code === 'manifest.missing' && !PROFILES[profile]!.requireManifest) continue;
      if (d.severity === 'warning') warnings++;
      if (d.severity === 'error') {
        errors++;
        if (d.profile || profile === base.profiles[0]) record(d);
      }
    }
    return { profile, ok: errors === 0, errors, warnings };
  });
  if (runtime) {
    for (const d of runtime.diagnostics) if (d.severity === 'error') record(d);
    for (const d of networkAtRuntime(runtime.external, base.profiles)) if (d.severity === 'error') record(d);
  }
  return {
    build: { id: m?.id ?? null, version: m?.version ?? null, digest: base.digest, files: base.files, ...base.size },
    protocol: m?.kadrum ?? null,
    multiplayerCompat: m?.multiplayer?.compat ?? null,
    sdk: base.sdk,
    compatibility,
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
    `- Files: ${b.files}, ${b.total} B total, ${b.initialEstimate} B initial (static estimate)${b.install ? `, ${b.install.listing} B of total for listings` : ''}`,
    `- Protocol: ${r.protocol ?? 'none'} · Multiplayer compat: ${r.multiplayerCompat ?? 'n/a'} · SDK: ${r.sdk ? 'yes' : 'no'}`,
    `- Requires: ${r.requires.length ? r.requires.join(', ') : 'nothing'}`,
    '',
    '| Profile | Static checks | Errors | Warnings |',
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
      `- Independent host: hello ${ms(r.runtime.independent.hello)}, ready ${ms(r.runtime.independent.ready)}, gameplay start ${ms(r.runtime.independent.gameplayStart)}`,
      `- Standalone: load ${ms(r.runtime.standalone.load)}`,
      '',
    );
    for (const [label, probe] of [['Host', e], ['Independent', r.runtime.independent], ['Standalone', r.runtime.standalone]] as const) {
      const traffic = probe.firstPlay;
      if (traffic) lines.push(`- ${label}: ${traffic.bytes} B through ${traffic.boundary} including install; ${traffic.requestedBytes} B requested (${traffic.workerBytes} B by the worker, uncompressed).`);
    }
    if (r.runtime.pwa) {
      const { installable, offlineLoad } = r.runtime.pwa;
      lines.push(`- PWA: installable ${installable === null ? 'unknown' : installable ? 'yes' : 'no'}, offline load ${ms(offlineLoad)}`, '');
    }
  } else {
    lines.push('Startup: not measured (run with `--run`).', '');
  }
  lines.push('## Unresolved', '');
  if (!r.unresolved.length) lines.push('None.');
  for (const d of r.unresolved) lines.push(`- \`${d.code}\`${d.profile ? ` (${d.profile})` : ''}${d.file ? ` ${d.file}${d.line ? `:${d.line}` : ''}` : ''}: ${d.message}`);
  return lines.join('\n') + '\n';
}
