import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MANIFEST_FILE, validateManifest, type Manifest } from './manifest.js';

/** Editing commands can run before the listing is complete. Keep the original text for in-place edits. */
export async function readManifest(dir: string) {
  const text = await readFile(join(dir, MANIFEST_FILE), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (text === null) return null;
  let manifest: Partial<Manifest>;
  try {
    manifest = JSON.parse(text);
  } catch (e) {
    throw new Error(`${MANIFEST_FILE} is not valid JSON: ${(e as Error).message}`);
  }
  const problem = validateManifest(manifest).errors.find(({ path, code }) =>
    !path || path.startsWith('offline') || (code !== 'manifest.field.missing' && ['entry', 'id', 'name'].includes(path)));
  if (problem) throw new Error(`${MANIFEST_FILE}: ${problem.message}`);
  return { text, manifest };
}
