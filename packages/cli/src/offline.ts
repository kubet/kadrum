import { posix } from 'node:path';
import type { ExportFile } from './files.js';
import type { Manifest } from './manifest.js';

export interface OfflineGroups {
  /** Files or directory prefixes, relative to the export. Unassigned files also install up front. */
  entry?: string[];
  deferred?: Record<string, string[]>;
  /** Exclusive initial limit and inclusive whole-export limit, in bytes. */
  initialBytes?: number;
  totalBytes?: number;
}

export interface Weight {
  initial: number;
  total: number;
  listing: number;
  deferred: Record<string, number>;
}

/** Group membership and byte accounting use the same path rules in generation, check and playback. */
export function inventory(files: ExportFile[], entry: string, manifest: Pick<Manifest, 'screenshots' | 'offline'>,
  scope: { worker: string; includes(path: string): boolean }) {
  const { offline } = manifest;
  const listing = new Set(Array.isArray(manifest.screenshots) ? manifest.screenshots.filter(s => typeof s === 'string').map(s => posix.normalize(s)) : []);
  const groups = new Map<string, string>();
  const issues: string[] = [];
  const weight: Weight = { initial: 0, total: 0, listing: 0, deferred: Object.create(null) };
  function assign(group: string, selections: string[]) {
    for (const selector of selections) {
      const path = posix.normalize(selector);
      let matched = false;
      for (const f of files) {
        if (!(path.endsWith('/') ? f.path.startsWith(path) : path === f.path) || !scope.includes(f.path)) continue;
        matched = true;
        const other = groups.get(f.path);
        if (other !== undefined && other !== group) issues.push(`${f.path} belongs to both ${other || 'entry'} and ${group}.`);
        else if (group && f.path === entry) issues.push(`Cannot defer the entry HTML ${entry}.`);
        else groups.set(f.path, group);
      }
      if (!matched) issues.push(`No installable files match "${selector}" under the entry folder.`);
    }
  }
  if (offline?.entry) assign('', offline.entry);
  for (const [group, paths] of Object.entries(offline?.deferred ?? {})) assign(group, paths);
  const initial = new Set<string>();
  for (const { path, size } of files) {
    weight.total += size;
    if (listing.has(path)) weight.listing += size;
    const group = groups.get(path);
    if (group) weight.deferred[group] = (weight.deferred[group] ?? 0) + size;
    else if (path === scope.worker || scope.includes(path)) {
      initial.add(path);
      weight.initial += size;
    }
  }
  return { groups, issues, weight, initial };
}

export function budgetFailures({ initialBytes, totalBytes }: OfflineGroups, { initial, total }: Pick<Weight, 'initial' | 'total'>) {
  const failures = [];
  if (initialBytes && initial >= initialBytes) failures.push({ code: 'size.initial', message: `First play needs ${initial} B; must be below ${initialBytes} B.` });
  if (totalBytes && total > totalBytes) failures.push({ code: 'size.total', message: `Export including listings is ${total} B; maximum ${totalBytes} B.` });
  return failures;
}
