import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MANIFEST_FILE } from './manifest.js';
import { changedFraction, decodePng, type Pixels } from './png.js';
import { harness, loadBrowser, playInput, stageAt } from './run.js';
import { serve } from './serve.js';

export interface ShotsOptions {
  /** Screenshots to keep. Default 3. */
  count?: number;
  /** Time over which they are spread, from the start of play. Default 6000 ms. */
  spanMs?: number;
  /** Wait for the SDK handshake and readiness. Default 15000 ms. */
  timeoutMs?: number;
}

export interface ShotsResult {
  /** Written files, relative to the export; also the new kadrum.json "screenshots". */
  files: string[];
  /** Frames dropped because they looked like one already kept. */
  skipped: number;
  /** Whether generic input reached gameplay-start (false also for games without the SDK). */
  gameplayStart: boolean;
}

export const SHOT_SIZE = { width: 1280, height: 720 };
const SHOTS_DIR = 'screenshots';
/** Frames with fewer changed cells than this look the same to a player. */
const NEAR_IDENTICAL = 0.005;

/**
 * Plays the export in Chromium at 1280x720 with the same generic input as `kadrum check --play`, saves distinct frames
 * to screenshots/1.png.., and lists them in kadrum.json "screenshots".
 */
export async function shots(dir: string, options: ShotsOptions = {}): Promise<ShotsResult> {
  const count = options.count ?? 3;
  const span = options.spanMs ?? 6000;
  const timeout = options.timeoutMs ?? 15000;
  const manifestFile = join(dir, MANIFEST_FILE);
  const text = await readFile(manifestFile, 'utf8').catch(() => null);
  if (text === null) throw new Error(`No ${MANIFEST_FILE} in ${dir}. Run: kadrum init ${dir}`);
  let manifest: { entry?: unknown };
  try {
    manifest = JSON.parse(text);
  } catch (e) {
    throw new Error(`${MANIFEST_FILE} is not valid JSON: ${(e as Error).message}`);
  }
  const entry = typeof manifest.entry === 'string' ? manifest.entry : 'index.html';

  const local = await serve(dir, 0, {}, '/kadrum-check/');
  const gameUrl = new URL(entry, local.url).href;
  const hosts = await harness(gameUrl);
  const browser = await loadBrowser();
  const kept: { png: Buffer; pixels: Pixels }[] = [];
  let skipped = 0;
  let gameplayStart = false;
  try {
    const page = await browser.newPage({ viewport: SHOT_SIZE });
    await page.goto(hosts.reference);
    if ((await stageAt(page, 'hello', Math.min(timeout, 5000))) !== null) await stageAt(page, 'ready', timeout);
    for (let i = 0; i < 6 && !gameplayStart; i++) {
      await playInput(page, gameUrl);
      gameplayStart = (await stageAt(page, 'gameplay-start', 500)) !== null;
    }
    // One frame per step; a frame that looks like a kept one is retried half a step later, up to twice the span.
    const step = span / count;
    const deadline = Date.now() + span * 2;
    let next = Date.now() + step;
    while (kept.length < count && Date.now() < deadline) {
      while (Date.now() < next) {
        await playInput(page, gameUrl);
        await page.waitForTimeout(Math.min(400, Math.max(0, next - Date.now())));
      }
      const png = await page.screenshot({ type: 'png' });
      const pixels = decodePng(png);
      if (kept.some((k) => changedFraction(k.pixels, pixels) < NEAR_IDENTICAL)) {
        skipped++;
        next = Date.now() + step / 2;
      } else {
        kept.push({ png, pixels });
        next = Date.now() + step;
      }
    }
  } finally {
    await browser.close();
    hosts.close();
    await local.close();
  }

  await mkdir(join(dir, SHOTS_DIR), { recursive: true });
  const files = kept.map((_, i) => `${SHOTS_DIR}/${i + 1}.png`);
  for (const [i, k] of kept.entries()) await writeFile(join(dir, files[i]!), k.png);
  // Fewer distinct frames than last time: drop the numbered files this command wrote before.
  for (let i = kept.length + 1; i <= count; i++) await rm(join(dir, SHOTS_DIR, `${i}.png`), { force: true });
  await writeFile(manifestFile, setJsonField(text, 'screenshots', files));
  return { files, skipped, gameplayStart };
}

/** Value spans of the top-level members of a JSON object, in order. */
function members(text: string): { key: string; start: number; end: number }[] {
  const out: { key: string; start: number; end: number }[] = [];
  let depth = 0;
  let expectKey = false;
  let key: string | null = null;
  let start = -1;
  const close = (at: number) => {
    if (key !== null && start >= 0) {
      let end = at;
      while (end > start && /\s/.test(text[end - 1]!)) end--;
      out.push({ key, start, end });
    }
    key = null;
    start = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"') {
      const from = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      if (depth !== 1) continue;
      if (expectKey) {
        key = JSON.parse(text.slice(from, i + 1)) as string;
        expectKey = false;
      } else if (key !== null && start < 0) start = from;
    } else if (ch === '{' || ch === '[') {
      if (depth === 1 && key !== null && start < 0) start = i;
      depth++;
      if (depth === 1) expectKey = true;
    } else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) close(i);
    } else if (depth === 1) {
      if (ch === ',') {
        close(i);
        expectKey = true;
      } else if (ch !== ':' && !/\s/.test(ch) && key !== null && start < 0) start = i;
    }
  }
  return out;
}

/**
 * Sets a top-level key of a JSON object to a list of strings, keeping every other byte of the text: the value is
 * replaced in place, or the key is appended after the last member in the file's own indentation.
 */
export function setJsonField(text: string, key: string, value: string[]): string {
  const pretty = text.includes('\n');
  const formatted = `[${value.map((v) => JSON.stringify(v)).join(pretty ? ', ' : ',')}]`;
  const list = members(text);
  const found = list.find((m) => m.key === key);
  if (found) return text.slice(0, found.start) + formatted + text.slice(found.end);
  const last = list.at(-1);
  if (!last) {
    const open = text.indexOf('{');
    return `${text.slice(0, open + 1)}${JSON.stringify(key)}:${pretty ? ' ' : ''}${formatted}${text.slice(open + 1)}`;
  }
  const indent = text.match(/\n([ \t]*)"/)?.[1];
  const member = pretty ? `,\n${indent ?? '  '}${JSON.stringify(key)}: ${formatted}` : `,${JSON.stringify(key)}:${formatted}`;
  return text.slice(0, last.end) + member + text.slice(last.end);
}
