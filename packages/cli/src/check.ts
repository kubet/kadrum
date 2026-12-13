import { lintMaterials } from '@kadrum/sdk/materials';
import { open, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { ExportReader, formatBytes, listFiles } from './files.js';
import { MANIFEST_FILE, validateManifest, type Manifest } from './manifest.js';
import { budgetFailures, inventory, type Weight } from './offline.js';
import { imageType, pngSize, webpSize } from './png.js';
import { getProfile, type Profile } from './profiles.js';
import { checkPwaSources, precache, PwaScan } from './pwa.js';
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
  size: { total: number; initialEstimate: number; install?: Weight };
  sdk: boolean;
  diagnostics: Diagnostic[];
}

const kindOf = (path: string): RefKind | null =>
  /\.html?$/i.test(path) ? 'html' : /\.css$/i.test(path) ? 'css' : /\.[cm]?js$/i.test(path) ? 'js' : null;

const PRECOMPRESSED = /\.(br|gz|unityweb)$/i;
const SDK_MARK = '@kadrum/sdk';

const dynamic = (ref: Ref) => ref.module && /^import\s*\(/.test(ref.evidence);
// An eager dependency matters more than a lazy import or a path-shaped string.
const priority = (r: Ref) => r.kind !== 'js' || (r.module && !dynamic(r)) ? 2 : r.module || r.network ? 1 : 0;

export async function check(dir: string, profileNames: string[] = ['kadrum']): Promise<CheckResult> {
  const profiles = profileNames.map(getProfile);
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
  const reader = new ExportReader(dir);
  const byPath = new Map<string, number>();
  const byLower = new Map<string, string>();
  const byBase = new Set<string>();
  let packedCount = 0;
  let firstPacked = '';
  for (const f of files) {
    byPath.set(f.path, f.size);
    byLower.set(f.path.toLowerCase(), f.path);
    byBase.add(posix.basename(f.path));
    result.size.total += f.size;
    if (PRECOMPRESSED.test(f.path)) {
      firstPacked ||= f.path;
      packedCount++;
    }
  }
  result.files = files.length;

  // Manifest
  let manifest: Manifest | null = null;
  let screenshots: unknown;
  if (byPath.has(MANIFEST_FILE)) {
    const text = await reader.text(MANIFEST_FILE);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      add({ code: 'manifest.parse', severity: 'error', file: MANIFEST_FILE, message: `kadrum.json is not valid JSON: ${(e as Error).message}` });
    }
    if (parsed !== undefined) {
      const v = validateManifest(parsed);
      screenshots = (parsed as Partial<Manifest> | null)?.screenshots;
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

  if (byPath.has(MATERIALS_FILE)) await checkMaterials(reader, byPath, add);

  // Screenshots
  for (const screenshot of manifest?.screenshots ?? []) {
    const path = posix.normalize(screenshot);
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
  const entry = posix.normalize(manifest?.entry ?? 'index.html');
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
  const pwa = (manifest?.offline || profiles.some((p) => p.pwa)) && byPath.has(entry)
    ? new PwaScan(entry, screenshots, manifest?.offline) : null;
  let importMap = false;
  for (const f of files) {
    const kind = kindOf(f.path);
    if (!kind) continue;
    const text = await reader.text(f.path);
    result.sdk ||= text.includes(SDK_MARK);
    if (f.path === entry) importMap = hasImportMap(text);
    if (kind !== 'css') pwa?.source(f.path, text);
    const seen = new Map<string, number>();
    for (const ref of extractRefs(f.path, text, kind)) {
      const index = seen.get(ref.raw);
      if (index === undefined) {
        seen.set(ref.raw, refs.length);
        refs.push(ref);
      } else if (priority(ref) > priority(refs[index]!)) refs[index] = ref;
    }
  }

  const inside = (p: string) => !p.startsWith('../') && p !== '..';
  const external: Ref[] = [];
  // Load graph for the initial-download estimate: HTML resources and static imports.
  const edges = new Map<string, string[]>();
  const edge = (from: string, to: string) => {
    const targets = edges.get(from);
    if (targets) targets.push(to);
    else edges.set(from, [to]);
  };

  for (const ref of refs) {
    const where = { file: ref.file, line: ref.line, evidence: ref.evidence };
    const dynamicImport = dynamic(ref);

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

    const heuristic = ref.kind === 'js' && !ref.module;
    let primary: string;
    let alternate: string | undefined;
    if (t.type === 'root') {
      primary = posix.normalize(t.path);
      add({
        code: 'path.root-absolute',
        severity: 'warning',
        ...where,
        message: `"${ref.raw}" is root-absolute; it breaks when the game is served from a sub-path (portals, Kadrum, itch.io).`,
        fix: 'Use a relative path. Vite: set `base: "./"`. Webpack: `output.publicPath = "auto"`.',
      });
    } else {
      // fetch() resolves against the document, import.meta.url-style against the script.
      const from = posix.dirname(ref.file);
      primary = posix.join(heuristic ? entryDir : from, t.path);
      if (heuristic && from !== entryDir) alternate = posix.join(from, t.path);
    }

    if (!inside(primary) && (!alternate || !inside(alternate))) {
      add({ code: 'path.outside-export', severity: 'error', ...where, message: `"${ref.raw}" points outside the export folder.`, fix: 'Copy the file into the export, or bundle it.' });
      continue;
    }
    const hit = byPath.has(primary) ? primary : alternate && byPath.has(alternate) ? alternate : undefined;
    if (hit) {
      if (ref.kind !== 'js' || (ref.module && !dynamicImport)) edge(ref.file, hit);
      continue;
    }
    const caseHit = byLower.get(primary.toLowerCase()) ?? (alternate && byLower.get(alternate.toLowerCase()));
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
    result.size.initialEstimate += byPath.get(f)!;
    const targets = edges.get(f);
    if (targets) for (const target of targets) queue.push(target);
  }

  // Pre-compressed builds
  if (packedCount) {
    add({
      code: 'server.precompressed',
      severity: 'warning',
      file: firstPacked,
      message: `${packedCount} pre-compressed file(s) need a matching Content-Encoding header; many static hosts and portals do not send one.`,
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
  if (manifest?.offline || pwa?.version !== undefined) {
    const { initial: installed, weight, issues } = inventory(files, entry, manifest ?? {}, precache(entryDir, screenshots));
    for (const message of issues) add({ code: 'pwa.groups', severity: 'error', file: MANIFEST_FILE, message });
    for (const path of initial) {
      if (installed.has(path)) continue;
      weight.initial += byPath.get(path)!;
      if (manifest?.offline) add({ code: 'pwa.entry', severity: 'error', file: path,
        message: 'A startup dependency is not in the entry group.', fix: 'Install it with the entry, or load it after play starts.' });
    }
    result.size.install = weight;
    result.size.initialEstimate = weight.initial;
    for (const d of budgetFailures(manifest?.offline ?? {}, weight)) add({ ...d, severity: 'error', file: MANIFEST_FILE });
  }
  for (const profile of profiles) {
    let total = result.size.total;
    if (profile.pwa && profile.total?.some((b) => total > b.bytes)) {
      const cache = precache(entryDir, screenshots);
      total = 0;
      for (const f of files) if (cache.includes(f.path)) total += f.size;
    }
    checkBudgets(profile, result.size.initialEstimate, total, add);
  }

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

  if (pwa) for (const d of await checkPwaSources(reader, files, byPath, pwa)) add(d);
  result.digest = await reader.digest(files);

  result.ok = !diagnostics.some((d) => d.severity === 'error');
  return result;
}

export function networkAtRuntime(external: string[], profiles: string[]): Diagnostic[] {
  if (!external.length) return [];
  const strict = profiles.filter((name) => getProfile(name).network === 'forbidden');
  if (!strict.length) {
    const hosts = new Set(external.map((url) => new URL(url).host));
    return [{ code: 'runtime.external', severity: 'info', message: `Requests to other origins: ${[...hosts].join(', ')}.` }];
  }
  return strict.flatMap((profile) => external.map((url) => ({
    code: 'network.forbidden', severity: 'error', profile, message: `Requested ${url} at runtime.`,
    fix: 'Bundle the resource into the export, or drop this destination.',
  })));
}

const MATERIALS_FILE = 'look/materials.json';

/** The same inventory check for authoring trees that aren't game exports. */
export async function checkMaterialLibrary(dir: string): Promise<Diagnostic[]> {
  const files = await listFiles(dir);
  const byPath = new Map(files.map(f => [f.path, f.size]));
  if (!byPath.has(MATERIALS_FILE))
    return [{ code: 'material.missing', severity: 'error', file: MATERIALS_FILE, message: 'Missing material library.' }];
  const findings: Diagnostic[] = [];
  await checkMaterials(new ExportReader(dir), byPath, d => findings.push(d));
  return findings;
}

async function checkMaterials(reader: ExportReader, byPath: Map<string, number>, add: (d: Diagnostic) => void) {
  const text = await reader.text(MATERIALS_FILE);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    add({ code: 'material.parse', severity: 'error', file: MATERIALS_FILE, message: `Invalid JSON: ${(e as Error).message}` });
    return;
  }

  // Only open exact entries in listFiles' regular-file inventory, never resolve a path supplied by the library.
  const assets: Record<string, { bytes: number; width: number; height: number }> = Object.create(null);
  for (const path of materialPaths(data)) {
    if (typeof path !== 'string' || !/\.webp$/i.test(path) || assets[path]) continue;
    const bytes = byPath.get(path);
    if (bytes === undefined) continue;
    const size = webpSize(await readHead(join(reader.root, path), 30), bytes);
    assets[path] = { bytes, width: size?.width ?? 0, height: size?.height ?? 0 };
  }
  for (const { code, message, file, object } of lintMaterials(data, assets)) {
    add({ code, severity: 'error', file, evidence: object, message: `${object}: ${message}` });
  }
}

function* materialPaths(data: unknown): Generator<unknown> {
  if (!data || typeof data !== 'object') return;
  const { bases, sheets, heroes, materials } = data as Record<string, unknown>;
  const entries = (v: unknown): unknown[] => v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v) : [];
  for (const variants of entries(bases)) if (Array.isArray(variants)) yield* variants;
  for (const sheet of entries(sheets)) if (sheet && typeof sheet === 'object' && 'file' in sheet) yield sheet.file;
  yield* entries(heroes);
  for (const mat of entries(materials)) {
    if (!mat || typeof mat !== 'object' || !('edition' in mat)) continue;
    const e = mat.edition;
    if (e && typeof e === 'object') {
      if ('map' in e) yield e.map;
      if ('relief' in e) yield e.relief;
    }
  }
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

function checkBudgets(profile: Profile, initialEstimate: number, total: number, add: (d: Diagnostic) => void) {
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
    if (total > b.bytes) add({ code: 'size.total', severity: b.severity, profile: profile.name, message: `${profile.pwa ? 'Precache' : 'Export'} size ${formatBytes(total)} exceeds ${b.label}.` });
  }
}
