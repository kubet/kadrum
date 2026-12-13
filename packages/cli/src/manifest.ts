import type { OfflineGroups } from './offline.js';

export const MANIFEST_FILE = 'kadrum.json';
export const SUPPORTED_PROTOCOLS = [1];

export type Input = 'keyboard' | 'mouse' | 'touch' | 'gamepad';

/** Fixed list: directories group games by these. */
export const CATEGORIES = [
  'action', 'arcade', 'puzzle', 'racing', 'sports', 'shooter', 'platformer', 'strategy',
  'simulation', 'adventure', 'rpg', 'card', 'word', 'music', 'casual',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const MAX_CATEGORIES = 3;
export const MAX_SCREENSHOTS = 6;
export const MAX_DESCRIPTION = 160;

export interface Manifest {
  kadrum: number;
  id: string;
  name: string;
  version: string;
  entry: string;
  /** One sentence for listings. */
  description?: string;
  categories?: Category[];
  /** Paths inside the export, 16:9 recommended. The first is the cover. */
  screenshots?: string[];
  offline?: OfflineGroups;
  presentation?: { orientation?: 'landscape' | 'portrait' | 'any'; aspectRatio?: string; resizable?: boolean };
  input?: Input[];
  capabilities?: { required?: string[]; optional?: string[] };
  multiplayer?: { compat: string };
  source?: { url?: string; license?: string };
  remix?: { of?: string; allowed?: boolean };
}

export interface Issue {
  code: string;
  path: string;
  message: string;
}

const ID = /^[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?$/;
export function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[-.]+/, '').slice(0, 64).replace(/[-.]+$/, '') || 'game';
}
const CAPABILITY = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/;
const RATIO = /^[1-9]\d*:[1-9]\d*$/;
const INPUTS = new Set(['keyboard', 'mouse', 'touch', 'gamepad']);
const ORIENTATIONS = new Set(['landscape', 'portrait', 'any']);
const IMAGE = /\.(png|jpe?g|webp)$/i;
const KNOWN = new Set([
  '$schema',
  'kadrum',
  'id',
  'name',
  'version',
  'entry',
  'description',
  'categories',
  'screenshots',
  'offline',
  'presentation',
  'input',
  'capabilities',
  'multiplayer',
  'source',
  'remix',
]);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Why `p` is not a path inside the export, or null. */
const outside = (p: string) =>
  /^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('/') || p.startsWith('\\')
    ? 'must be a path relative to the export root'
    : p.split(/[\\/]/).includes('..')
      ? 'must not leave the export root'
      : null;

/** Validates a parsed kadrum.json. Codes are stable; conformance/manifests pins them. */
export function validateManifest(value: unknown): { manifest: Manifest | null; errors: Issue[]; warnings: Issue[] } {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const err = (code: string, path: string, message: string) => errors.push({ code, path, message });

  if (!isObject(value)) {
    err('manifest.type', '', 'Manifest must be a JSON object.');
    return { manifest: null, errors, warnings };
  }
  const m = value;

  const string = (path: string, opts: { required?: boolean; max?: number } = {}): string | undefined => {
    const v = m[path];
    if (v === undefined) {
      if (opts.required) err('manifest.field.missing', path, `"${path}" is required.`);
      return undefined;
    }
    if (typeof v !== 'string' || v.trim() === '') {
      err('manifest.field.type', path, `"${path}" must be a non-empty string.`);
      return undefined;
    }
    if (opts.max && v.length > opts.max) err('manifest.field.value', path, `"${path}" exceeds ${opts.max} characters.`);
    return v;
  };

  if (m.kadrum === undefined) err('manifest.field.missing', 'kadrum', '"kadrum" (protocol version) is required.');
  else if (!Number.isInteger(m.kadrum)) err('manifest.field.type', 'kadrum', '"kadrum" must be an integer.');
  else if (!SUPPORTED_PROTOCOLS.includes(m.kadrum as number)) {
    err('manifest.protocol-unsupported', 'kadrum', `Protocol ${m.kadrum} is not supported (supported: ${SUPPORTED_PROTOCOLS.join(', ')}).`);
  }

  const id = string('id', { required: true });
  if (id !== undefined && !ID.test(id)) {
    err('manifest.field.value', 'id', '"id" must be 1-64 chars of a-z, 0-9, "." or "-", starting and ending alphanumeric.');
  }
  string('name', { required: true, max: 80 });
  string('version', { required: true, max: 64 });

  const entry = string('entry', { required: true });
  if (entry !== undefined) {
    const why = outside(entry);
    if (why) err('manifest.field.value', 'entry', `"entry" ${why}.`);
    else if (!/\.html?$/i.test(entry)) err('manifest.field.value', 'entry', '"entry" must be an HTML file.');
  }

  const description = string('description', { max: MAX_DESCRIPTION });
  if (description !== undefined && /[\r\n]/.test(description)) {
    err('manifest.field.value', 'description', '"description" must be one sentence on one line.');
  }

  if (m.categories !== undefined) {
    const list = m.categories;
    if (!Array.isArray(list)) err('manifest.field.type', 'categories', '"categories" must be an array.');
    else {
      if (list.length < 1 || list.length > MAX_CATEGORIES) {
        err('manifest.field.value', 'categories', `"categories" takes 1 to ${MAX_CATEGORIES} values (got ${list.length}).`);
      }
      list.forEach((v, i) => {
        if (!(CATEGORIES as readonly unknown[]).includes(v)) {
          err('manifest.field.value', `categories[${i}]`, `Unknown category ${JSON.stringify(v)}. Use: ${CATEGORIES.join(', ')}.`);
        } else if (list.indexOf(v) !== i) {
          err('manifest.field.value', `categories[${i}]`, `Category "${v}" is listed twice.`);
        }
      });
    }
  }

  if (m.screenshots !== undefined) {
    const list = m.screenshots;
    if (!Array.isArray(list)) err('manifest.field.type', 'screenshots', '"screenshots" must be an array.');
    else {
      if (list.length > MAX_SCREENSHOTS) {
        err('manifest.field.value', 'screenshots', `"screenshots" takes at most ${MAX_SCREENSHOTS} files (got ${list.length}).`);
      }
      list.forEach((v, i) => {
        const at = `screenshots[${i}]`;
        if (typeof v !== 'string' || v.trim() === '') return void err('manifest.field.type', at, 'Each screenshot must be a non-empty path.');
        const why = outside(v);
        if (why) err('manifest.field.value', at, `Screenshot "${v}" ${why}.`);
        else if (!IMAGE.test(v)) err('manifest.field.value', at, `Screenshot "${v}" must be a .png, .jpg or .webp file.`);
        else if (list.indexOf(v) !== i) err('manifest.field.value', at, `Screenshot "${v}" is listed twice.`);
      });
    }
  }

  if (m.offline !== undefined) {
    const o = m.offline;
    const invalid = (path: string, message: string) => err('manifest.field.value', path, message);
    const paths = (list: unknown, path: string) => {
      if (!Array.isArray(list) || !list.length || list.some(s => typeof s !== 'string' || !s.trim() || outside(s) || s.includes('\\'))) {
        invalid(path, `"${path}" must list relative file paths or folders ending in "/".`);
      }
    };
    if (!isObject(o)) err('manifest.field.type', 'offline', '"offline" must be an object.');
    else {
      for (const key of Object.keys(o)) {
        if (!['entry', 'deferred', 'initialBytes', 'totalBytes'].includes(key)) invalid(`offline.${key}`, `Unknown offline option "${key}".`);
      }
      for (const key of ['initialBytes', 'totalBytes']) {
        const n = o[key];
        if (n !== undefined && (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0)) invalid(`offline.${key}`, `"${key}" must be a positive number of whole bytes.`);
      }
      if (o.entry !== undefined) paths(o.entry, 'offline.entry');
      if (o.deferred !== undefined) {
        if (!isObject(o.deferred)) err('manifest.field.type', 'offline.deferred', 'Use named groups of paths.');
        else for (const [id, list] of Object.entries(o.deferred)) {
          if (!ID.test(id) || id === 'entry') invalid(`offline.deferred.${id}`, `Invalid deferred group id "${id}".`);
          paths(list, `offline.deferred.${id}`);
        }
      }
    }
  }

  if (m.presentation !== undefined) {
    const p = m.presentation;
    if (!isObject(p)) err('manifest.field.type', 'presentation', '"presentation" must be an object.');
    else {
      if (p.orientation !== undefined && !ORIENTATIONS.has(p.orientation as string)) {
        err('manifest.field.value', 'presentation.orientation', 'Use "landscape", "portrait" or "any".');
      }
      if (p.aspectRatio !== undefined && (typeof p.aspectRatio !== 'string' || !RATIO.test(p.aspectRatio))) {
        err('manifest.field.value', 'presentation.aspectRatio', 'Use "W:H", for example "16:9".');
      }
      if (p.resizable !== undefined && typeof p.resizable !== 'boolean') {
        err('manifest.field.type', 'presentation.resizable', '"resizable" must be a boolean.');
      }
    }
  }

  if (m.input !== undefined) {
    if (!Array.isArray(m.input)) err('manifest.field.type', 'input', '"input" must be an array.');
    else {
      m.input.forEach((v, i) => {
        if (!INPUTS.has(v as string)) err('manifest.field.value', `input[${i}]`, `Unknown input "${v}". Use keyboard, mouse, touch, gamepad.`);
      });
    }
  }

  if (m.capabilities !== undefined) {
    const c = m.capabilities;
    if (!isObject(c)) err('manifest.field.type', 'capabilities', '"capabilities" must be an object.');
    else {
      const lists: Record<string, string[]> = {};
      for (const key of ['required', 'optional'] as const) {
        const list = c[key];
        if (list === undefined) continue;
        if (!Array.isArray(list)) {
          err('manifest.field.type', `capabilities.${key}`, `"capabilities.${key}" must be an array.`);
          continue;
        }
        lists[key] = list.filter((v, i) => {
          const ok = typeof v === 'string' && CAPABILITY.test(v);
          if (!ok) err('manifest.field.value', `capabilities.${key}[${i}]`, `Invalid capability name ${JSON.stringify(v)}.`);
          return ok;
        });
      }
      const both = (lists.required ?? []).filter((v) => lists.optional?.includes(v));
      if (both.length) err('manifest.field.value', 'capabilities', `Listed as both required and optional: ${both.join(', ')}.`);
    }
  }

  if (m.multiplayer !== undefined) {
    const mp = m.multiplayer;
    if (!isObject(mp)) err('manifest.field.type', 'multiplayer', '"multiplayer" must be an object.');
    else if (typeof mp.compat !== 'string' || mp.compat === '') {
      err('manifest.field.missing', 'multiplayer.compat', '"multiplayer.compat" (network compatibility version) is required.');
    }
  }

  if (m.source !== undefined) {
    const s = m.source;
    if (!isObject(s)) err('manifest.field.type', 'source', '"source" must be an object.');
    else {
      if (s.url !== undefined && (typeof s.url !== 'string' || !/^https?:\/\//.test(s.url))) {
        err('manifest.field.value', 'source.url', '"source.url" must be an http(s) URL.');
      }
      if (s.license !== undefined && typeof s.license !== 'string') {
        err('manifest.field.type', 'source.license', '"source.license" must be a string (SPDX id recommended).');
      }
    }
  }

  if (m.remix !== undefined) {
    const r = m.remix;
    if (!isObject(r)) err('manifest.field.type', 'remix', '"remix" must be an object.');
    else {
      if (r.of !== undefined && typeof r.of !== 'string') err('manifest.field.type', 'remix.of', '"remix.of" must be a string.');
      if (r.allowed !== undefined && typeof r.allowed !== 'boolean') {
        err('manifest.field.type', 'remix.allowed', '"remix.allowed" must be a boolean.');
      }
    }
  }

  for (const key of Object.keys(m)) {
    if (!KNOWN.has(key) && !key.startsWith('x-')) {
      warnings.push({ code: 'manifest.field.unknown', path: key, message: `Unknown field "${key}". Prefix extensions with "x-".` });
    }
  }

  return { manifest: errors.length ? null : (m as unknown as Manifest), errors, warnings };
}
