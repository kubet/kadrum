import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { MANIFEST_FILE, MAX_SCREENSHOTS } from './manifest.js';
import { changedFraction, decodePng, type Pixels } from './png.js';
import { readManifest } from './read-manifest.js';
import { playInput, startPlay, waitForReady, withGame } from './run.js';

export interface ShotsOptions {
  /** Distinct frames to keep, from 1 to 6. Default 3. */
  count?: number;
  /** Spread automatic captures over this many milliseconds. Default 6000. */
  spanMs?: number;
  /** Explicit times in ms after play starts. Every frame is kept. */
  at?: number[];
  format?: 'webp' | 'png';
  timeoutMs?: number;
}

export interface ShotsResult {
  files: string[];
  skipped: number;
  /** False also for games without the SDK. */
  gameplayStart: boolean;
}

export async function shots(dir: string, options: ShotsOptions = {}): Promise<ShotsResult> {
  const { count = 3, spanMs = 6000, timeoutMs = 15000, format = 'webp' } = options;
  const at = options.at?.slice().sort((a, b) => a - b);
  if (at && options.count !== undefined) throw new Error('Choose --at for specific times or --count for automatic captures, not both.');
  if (at && (!at.length || at.length > MAX_SCREENSHOTS || at.some((t) => !Number.isFinite(t) || t < 0))) {
    throw new Error(`--at takes 1 to ${MAX_SCREENSHOTS} non-negative times in seconds, e.g. --at 5,60,110.`);
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_SCREENSHOTS) throw new Error(`--count must be an integer from 1 to ${MAX_SCREENSHOTS}.`);
  if (!Number.isFinite(spanMs) || spanMs <= 0) throw new Error('spanMs must be positive.');
  const source = await readManifest(dir);
  if (!source) throw new Error(`No ${MANIFEST_FILE} in ${dir}. Run: kadrum init ${dir}`);
  const entry = source.manifest.entry ?? 'index.html';
  if (!(await stat(join(dir, entry)).catch(() => null))?.isFile()) throw new Error(`Missing ${entry} in ${dir}. Check "entry" in ${MANIFEST_FILE}.`);

  const frames: Buffer[] = [];
  let skipped = 0;
  const gameplayStart = await withGame({ dir, entry }, async (browser, gameUrl, host) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(host);
    await waitForReady(page, timeoutMs, Math.min(timeoutMs, 5000));
    const started = await startPlay(page, gameUrl);
    const start = Date.now();
    const step = spanMs / count;
    const previous: Pixels[] = [];
    const direct = format === 'webp' && (at || count === 1) ? await page.context().newCDPSession(page) : null;
    let next = start + step;
    while (at ? frames.length < at.length : frames.length < count && Date.now() < start + spanMs * 2) {
      if (at) next = start + at[frames.length]!;
      while (Date.now() < next) {
        await playInput(page, gameUrl);
        await page.waitForTimeout(Math.min(400, Math.max(0, next - Date.now())));
      }
      if (direct) {
        const { data } = await direct.send('Page.captureScreenshot', { format: 'webp', quality: 88 });
        frames.push(Buffer.from(data, 'base64'));
        continue;
      }
      const png = await page.screenshot();
      if (!at && count > 1) {
        const pixels = decodePng(png);
        // Retry half a step later if fewer than 0.5% of cells changed.
        if (previous.some((p) => changedFraction(p, pixels) < 0.005)) {
          skipped++;
          next = Date.now() + step / 2;
          continue;
        }
        previous.push(pixels);
      }
      frames.push(png);
      next = Date.now() + step;
    }
    if (!direct && format === 'webp') {
      for (const [i, png] of frames.entries()) frames[i] = await toWebp(page, png);
    }
    return started;
  });

  await mkdir(join(dir, 'screenshots'), { recursive: true });
  const files = frames.map((_, i) => `screenshots/${i + 1}.${format}`);
  for (const [i, frame] of frames.entries()) await writeFile(join(dir, files[i]!), frame);
  await writeFile(join(dir, MANIFEST_FILE), setJsonField(source.text, 'screenshots', files));
  const previous = source.manifest.screenshots;
  if (Array.isArray(previous)) {
    for (const file of previous) {
      if (typeof file === 'string' && /^screenshots\/[1-6]\.(png|webp)$/.test(file) && !files.includes(file)) {
        await rm(join(dir, file), { force: true });
      }
    }
  }
  return { files, skipped, gameplayStart };
}

/** Encode the exact frame that passed the comparison, without recapturing a moving game. */
async function toWebp(page: Page, png: Buffer) {
  const data = await page.evaluate<string>(`(async () => {
    const img = new Image();
    img.src = 'data:image/png;base64,${png.toString('base64')}';
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.88).split(',')[1];
  })()`);
  return Buffer.from(data, 'base64');
}

/** Edit a validated JSON object without reformatting unrelated fields. */
export function setJsonField(text: string, key: string, value: string[]): string {
  const newline = text.match(/\r?\n/)?.[0];
  const formatted = `[${value.map((v) => JSON.stringify(v)).join(newline ? ', ' : ',')}]`;
  let depth = 0, start = -1, end = -1;
  // Consume strings whole, so brackets, commas and escaped quotes inside them never delimit fields.
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"(?:\s*:\s*)?|[{}[\],]/g)) {
    const s = token[0];
    if (depth === 1 && (s === ',' || s === '}') && start >= 0 && end < 0) {
      end = token.index;
      while (/\s/.test(text[end - 1]!)) end--;
    }
    if (s === '{' || s === '[') depth++;
    else if (s === '}' || s === ']') depth--;
    else if (depth === 1 && s.startsWith('"') && !s.endsWith('"') && JSON.parse(s.slice(0, s.lastIndexOf(':'))) === key) {
      start = token.index + s.length;
      end = -1;
    }
  }
  if (end >= 0) return text.slice(0, start) + formatted + text.slice(end);
  const before = text.slice(0, text.lastIndexOf('}')).trimEnd();
  const indent = text.match(/\n([ \t]*)"/)?.[1] ?? '  ';
  const separator = (before.endsWith('{') ? '' : ',') + (newline ? newline + indent : '');
  return `${before}${separator}${JSON.stringify(key)}:${newline ? ' ' : ''}${formatted}${text.slice(before.length)}`;
}
