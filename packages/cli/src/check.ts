import { open, readFile, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { digest, formatBytes, listFiles, type ExportFile } from './files.js';
import { MANIFEST_FILE, validateManifest, type Manifest } from './manifest.js';
import { imageType, pngSize } from './png.js';
import { PROFILES, type Profile } from './profiles.js';
import { checkPwa } from './pwa.js';
import { classify, extractRefs, hasImportMap, isBareSpecifier, isPackageName, type Ref, type RefKind } from './refs.js';

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  code: string;
  severity: Severity;
  message: string;
  file?: string;
  line?: number;
  evidence?: string;
  fix?: string;
  profile?: string;
}

export interface CheckResult {
  dir: string;
  profiles: string[];
  ok: boolean;
  digest: string | null;
  manifest: Manifest | null;
  files: number;
  size: { total: number; initialEstimate: number };
  sdk: boolean;
  diagnostics: Diagnostic[];
}

const kindOf = (path: string): RefKind | null =>
  /\.html?$/i.test(path) ? 'html' : /\.css$/i.test(path) ? 'css' : /\.[cm]?js$/i.test(path) ? 'js' : null;

const PRECOMPRESSED = /\.(br|gz|unityweb)$/i;
const SDK_MARK = '@kadrum/sdk';

export async function check(dir: string, profileNames: string[] = ['kadrum']): Promise<CheckResult> {
  const profiles = profileNames.map((name) => {
    const p = PROFILES[name];
    if (!p) throw new Error(`Unknown profile "${name}". Available: ${Object.keys(PROFILES).join(', ')}.`);
    return p;
  });
  const diagnostics: Diagnostic[] = [];
  const add = (d: Diagnostic) => diagnostics.push(d);
  const result: CheckResult = {
    dir,
    profiles: profileNames,
    ok: false,
    digest: null,
    manifest: null,
    files: 0,
    size: { total: 0, initialEstimate: 0 },
    sdk: false,
    diagnostics,
  };

  if (!(await stat(dir).catch(() => null))?.isDirectory()) {
    add({ code: 'export.missing', severity: 'error', message: `${dir} is not a directory.`, fix: 'Pass the folder your build writes its export to (for example dist/).' });
    return result;
  }

  const files = await listFiles(dir);
  const byPath = new Map(files.map((f) => [f.path, f]));
  const byLower = new Map<string, string>();
  const byBase = new Map<string, string[]>();
  for (const f of files) {
    byLower.set(f.path.toLowerCase(), f.path);
    const base = posix.basename(f.path);
    byBase.set(base, [...(byBase.get(base) ?? []), f.path]);
  }
  result.files = files.length;
  result.size.total = files.reduce((n, f) => n + f.size, 0);

  // Manifest
  let manifest: Manifest | null = null;
  if (byPath.has(MANIFEST_FILE)) {
    const text = await readFile(join(dir, MANIFEST_FILE), 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      add({ code: 'manifest.parse', severity: 'error', file: MANIFEST_FILE, message: `kadrum.json is not valid JSON: ${(e as Error).message}` });
    }
    if (parsed !== undefined) {
      const v = validateManifest(parsed);
      for (const i of v.errors) add({ code: i.code, severity: 'error', file: MANIFEST_FILE, evidence: i.path, message: i.message });
      for (const i of v.warnings) add({ code: i.code, severity: 'warning', file: MANIFEST_FILE, evidence: i.path, message: i.message });
      manifest = v.manifest;
    }
  } else {
    const required = profiles.some((p) => p.requireManifest);
    add({
      code: 'manifest.missing',
      severity: required ? 'error' : 'info',
      message: 'No kadrum.json at the export root.',
      fix: 'Run `kadrum init <export-dir>`, then move kadrum.json to the folder your build copies verbatim (Vite: public/).',
    });
  }
  result.manifest = manifest;

  // Screenshots
  for (const path of manifest?.screenshots ?? []) {
    if (!byPath.has(path)) {
      const near = byLower.get(path.toLowerCase());
      add({
        code: 'screenshot.missing',
        severity: 'error',
        file: MANIFEST_FILE,
        evidence: path,
        message: near ? `Screenshot "${path}" not found; "${near}" differs only in case.` : `Screenshot "${path}" is not in the export.`,
        fix: 'Run `kadrum shots <export-dir>`, or fix the path in "screenshots".',
      });
      continue;
    }
    const head = await readHead(join(dir, path), 24);
    const type = imageType(head);
    const named = /\.png$/i.test(path) ? 'png' : /\.webp$/i.test(path) ? 'webp' : 'jpeg';
    if (type !== named) {
      add({
        code: 'screenshot.format',
        severity: 'error',
        file: path,
        message: `${type ? `A ${type.toUpperCase()} file` : 'Not an image'} named .${path.split('.').pop()}; browsers get it with the wrong Content-Type.`,
        fix: `Save it as ${named.toUpperCase()}, or rename it to match its format.`,
      });
      continue;
    }
    const size = pngSize(head);
    if (size && Math.abs((size.width * 9) / (size.height * 16) - 1) > 0.01) {
      add({
        code: 'screenshot.aspect',
        severity: 'warning',
        file: path,
        message: `${size.width}x${size.height} is not 16:9; listings crop it to 16:9.`,
        fix: 'Capture at 16:9, for example 1280x720 with `kadrum shots <export-dir>`.',
      });
    }
  }

  // Entry
  const entry = manifest?.entry ?? 'index.html';
  if (!byPath.has(entry)) {
    const near = byLower.get(entry.toLowerCase());
    add({
      code: 'entry.missing',
      severity: 'error',
      message: near ? `Entry "${entry}" not found; "${near}" differs only in case.` : `Entry "${entry}" not found in the export.`,
      fix: manifest ? 'Set "entry" in kadrum.json to the HTML file that starts the game.' : 'Add index.html or a kadrum.json with "entry".',
    });
  }
  const entryDir = posix.dirname(entry);

  // References
  const refs: Ref[] = [];
  const texts = new Map<string, string>();
  for (const f of files) {
    const kind = kindOf(f.path);
    if (!kind) continue;
    const text = await readFile(join(dir, f.path), 'utf8');
    texts.set(f.path, text);
    if (text.includes(SDK_MARK)) result.sdk = true;
    refs.push(...extractRefs(f.path, text, kind));
  }

  const inside = (p: string) => !p.startsWith('../') && p !== '..';
  const seen = new Set<string>();
  const external: Ref[] = [];
  const importMap = [...texts].some(([p, t]) => kindOf(p) === 'html' && hasImportMap(t));
  // Load graph for the initial-download estimate: HTML resources and static imports.
  const edges = new Map<string, string[]>();
  const edge = (from: string, to: string) => edges.set(from, [...(edges.get(from) ?? []), to]);

  for (const ref of refs) {
    const key = `${ref.file}\0${ref.raw}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const where = { file: ref.file, line: ref.line, evidence: ref.evidence };
    const dynamicImport = ref.module && /^import\s*\(/.test(ref.evidence);

    if (ref.module && isBareSpecifier(ref.raw)) {
      // Dynamic bare imports are often guarded Node-only branches (Emscripten glue); only static ones are certain failures.
      if (!importMap && !dynamicImport && isPackageName(ref.raw)) {
        add({
          code: 'module.bare-specifier',
          severity: 'error',
          ...where,
          message: `Imports "${ref.raw}"; browsers cannot resolve bare module names without an import map.`,
          fix: 'Ship the bundled build (Vite/esbuild output), or add an import map to the entry HTML.',
        });
      }
      continue;
    }

    const t = classify(ref.raw);
    if (t.type === 'ignore') continue;
    if (t.type === 'external') {
      if (ref.kind !== 'js' || ref.network || ref.module) external.push(ref);
      if (/^(?:http|ws):\/\//i.test(t.url)) {
        add({
          code: 'network.insecure',
          severity: 'warning',
          ...where,
          message: `${t.url} uses ${t.url.split(':')[0]}://; browsers block it as mixed content when the game is served over HTTPS.`,
          fix: `Use ${t.url.startsWith('ws') ? 'wss' : 'https'}://, or bundle the resource.`,
        });
      }
      continue;
    }

    const fromFile = posix.normalize(posix.join(posix.dirname(ref.file), t.type === 'root' ? '/' : '', t.path));
    let candidates: string[];
    if (t.type === 'root') {
      candidates = [posix.normalize(t.path)];
      add({
        code: 'path.root-absolute',
        severity: 'warning',
        ...where,
        message: `"${ref.raw}" is root-absolute; it breaks when the game is served from a sub-path (portals, Kadrum, itch.io).`,
        fix: 'Use a relative path. Vite: set `base: "./"`. Webpack: `output.publicPath = "auto"`.',
      });
    } else if (ref.kind === 'js' && !ref.module) {
      // fetch() resolves against the document, import.meta.url-style against the script.
      candidates = [posix.normalize(posix.join(entryDir, t.path)), fromFile];
    } else {
      // HTML, CSS and module specifiers resolve against the file that contains them.
      candidates = [fromFile];
    }

    if (!candidates.some(inside)) {
      add({ code: 'path.outside-export', severity: 'error', ...where, message: `"${ref.raw}" points outside the export folder.`, fix: 'Copy the file into the export, or bundle it.' });
      continue;
    }
    const hit = candidates.find((c) => byPath.has(c));
    if (hit) {
      if (ref.kind !== 'js' || (ref.module && !dynamicImport)) edge(ref.file, hit);
      continue;
    }
    const caseHit = candidates.map((c) => byLower.get(c.toLowerCase())).find(Boolean);
    if (caseHit) {
      add({
        code: 'path.case-mismatch',
        severity: 'error',
        ...where,
        message: `"${ref.raw}" matches "${caseHit}" only case-insensitively. Works on macOS/Windows, 404s on most servers.`,
        fix: `Rename the file or the reference so both are "${caseHit}".`,
      });
      continue;
    }
    const heuristic = ref.kind === 'js' && !ref.module;
    // Bare file names in JS strings often go through a loader base path (Phaser setPath, etc.).
    if (heuristic && !t.path.includes('/') && byBase.has(t.path)) continue;
    add({
      code: 'asset.missing',
      severity: heuristic ? 'warning' : 'error',
      ...where,
      message: heuristic
        ? `String "${ref.raw}" looks like an asset path, but no matching file is in the export.`
        : ref.module
          ? `Imports "${ref.raw}", which is not in the export.`
          : `"${ref.raw}" is referenced but not in the export.`,
      fix: heuristic
        ? 'If this asset is loaded at runtime, make sure the build copies it. Ignore if the string is not a path.'
        : 'Add the file to the export or fix the path.',
    });
  }

  const initial = new Set<string>();
  const queue = byPath.has(entry) ? [entry] : [];
  while (queue.length) {
    const f = queue.pop()!;
    if (initial.has(f)) continue;
    initial.add(f);
    queue.push(...(edges.get(f) ?? []));
  }

  // Pre-compressed builds
  const packed = files.filter((f) => PRECOMPRESSED.test(f.path));
  if (packed.length) {
    add({
      code: 'server.precompressed',
      severity: 'warning',
      file: packed[0]!.path,
      message: `${packed.length} pre-compressed file(s) need a matching Content-Encoding header; many static hosts and portals do not send one.`,
      fix: 'Unity: Publishing Settings > enable Decompression Fallback, or set Compression Format to Disabled. Otherwise serve uncompressed files.',
    });
  }

  // SDK integration
  const declaresCapabilities = !!manifest?.capabilities?.required?.length || !!manifest?.capabilities?.optional?.length;
  if (manifest && !result.sdk) {
    add({
      code: 'sdk.absent',
      severity: declaresCapabilities ? 'warning' : 'info',
      message: declaresCapabilities
        ? 'kadrum.json declares capabilities, but no @kadrum/sdk code is in the build, so it can never request them.'
        : 'No @kadrum/sdk in the build. Hosts can embed it but cannot see when it is ready or playing.',
      fix: 'Import @kadrum/sdk and call kadrum({...}).ready() once the game accepts input.',
    });
  }

  // Sizes
  result.size.initialEstimate = [...initial].reduce((n, p) => n + (byPath.get(p) as ExportFile).size, 0);
  for (const profile of profiles) checkBudgets(profile, result, add);

  // Network
  const strict = profiles.filter((p) => p.network === 'forbidden');
  for (const ref of external) {
    const at = { file: ref.file, line: ref.line, evidence: ref.evidence };
    const message = `${ref.network ? 'Network call to' : 'Loads'} ${ref.raw}.`;
    if (!strict.length) add({ code: 'network.external', severity: 'info', ...at, message });
    for (const p of strict) {
      add({ code: 'network.forbidden', severity: 'error', profile: p.name, ...at, message, fix: 'Bundle the resource into the export, or drop this destination.' });
    }
  }
  for (const p of strict) {
    if (manifest?.multiplayer) {
      add({ code: 'network.forbidden', severity: 'error', profile: p.name, file: MANIFEST_FILE, evidence: 'multiplayer', message: 'Manifest declares multiplayer, which needs network access.' });
    }
  }

  result.digest = await digest(dir, files);
  if (profiles.some((p) => p.pwa) && byPath.has(entry)) diagnostics.push(...(await checkPwa(dir, files, entry)));

  result.ok = !diagnostics.some((d) => d.severity === 'error');
  return result;
}

async function readHead(file: string, bytes: number): Promise<Buffer> {
  const handle = await open(file, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(bytes), 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function checkBudgets(profile: Profile, result: CheckResult, add: (d: Diagnostic) => void) {
  const { total, initialEstimate } = result.size;
  for (const b of profile.initial ?? []) {
    if (initialEstimate > b.bytes) {
      add({ code: 'size.initial', severity: b.severity, profile: profile.name, message: `Initial download estimate ${formatBytes(initialEstimate)} exceeds ${b.label}.` });
    } else if (total > b.bytes) {
      add({
        code: 'size.initial-unverified',
        severity: 'info',
        profile: profile.name,
        message: `Static estimate ${formatBytes(initialEstimate)} is under ${b.label}, but the export totals ${formatBytes(total)}; files loaded by script were not measured.`,
      });
    }
  }
  for (const b of profile.total ?? []) {
    if (total > b.bytes) add({ code: 'size.total', severity: b.severity, profile: profile.name, message: `Export size ${formatBytes(total)} exceeds ${b.label}.` });
  }
}
