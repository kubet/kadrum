import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import type { CDPSession, Page } from 'playwright-core';
import { MANIFEST_FILE, MAX_SCREENSHOTS } from './manifest.js';
import { changedFraction, decodePng, type Pixels } from './png.js';
import { readManifest } from './read-manifest.js';
import { distribution, meter, routeStats, type Trace } from './route-perf.js';
import { routeScript, viewportSize } from './route-script.js';
import { sheet, type Panel } from './route-sheet.js';
import { startPlay, waitForReady, withGame } from './run.js';

const listingSize = { width: 1280, height: 720 };

export interface ShotsOptions {
  /** Distinct frames to keep, from 1 to 6. Default 3. */
  count?: number;
  /** Spread automatic captures over this many milliseconds. Default 6000. */
  spanMs?: number;
  /** Times in ms after play starts, in file order. Only listings have a six-frame limit. */
  at?: number[];
  /** Comma-separated controls in seconds from gameplay-start, e.g. 0:down:640:360,1:up. */
  input?: string;
  /** Also save to the static folder copied into the export by a build. Requires the same game id. */
  saveTo?: string;
  /** Write previews here instead of changing the listing or its images. */
  output?: string;
  /** Preview dimensions in CSS pixels, e.g. 844x390. */
  viewport?: string;
  /** Enable touch detection, tap to start and allow scheduled touchstart, touchmove and touchend. */
  touch?: boolean;
  /** Replay the same route in real time to measure frame pacing and WebGL draw calls. */
  perf?: boolean;
  format?: 'webp' | 'png';
  timeoutMs?: number;
}

interface Distribution {
  p50: number;
  p95: number;
  max: number;
}

export interface ShotsResult {
  files: string[];
  skipped: number;
  /** Reason an automatic capture ended before collecting all requested frames. */
  stopped?: string;
  /** False also for games without the SDK. */
  gameplayStart: boolean;
  /** Complete browser animation intervals during a separate, unstepped run. */
  perf?: {
    viewport: string;
    touch: boolean;
    durationMs: number;
    intervals: number;
    over33ms: number;
    frameMs: Distribution | null;
    drawCalls: Distribution | null;
  };
}

interface Control {
  ms: number;
  apply(page: Page, cdp: CDPSession): Promise<void>;
}

function controls(input: string, viewport: typeof listingSize, touch: boolean,
  contacts = new Map<number, { id: number; x: number; y: number }>()) {
  const sequence: Control[] = [];
  for (const token of input.split(',')) {
    const [seconds, action, ...args] = token.split(':').map((s) => s.trim());
    const ms = Math.round(Number(seconds) * 1000);
    const invalid = () => new Error(`Invalid --input "${token}". Use increasing seconds, e.g. 0:down:640:360,0.5:move:800:360,1:up,2:press:Space.`);
    if (!seconds || !Number.isSafeInteger(ms) || ms < (sequence.at(-1)?.ms ?? 0)) throw invalid();
    const position = (offset: number) => {
      const x = Number(args[offset]), y = Number(args[offset + 1]);
      if (args.length !== offset + 2 || !args[offset] || !args[offset + 1] || !(x >= 0 && x < viewport.width && y >= 0 && y < viewport.height)) {
        throw new Error(`Invalid --input "${token}". Use ${action}:${offset ? 'id:' : ''}x:y in the ${viewport.width}x${viewport.height} viewport.`);
      }
      return { x, y };
    };
    if (action === 'up' && !args.length) {
      sequence.push({ ms, apply: (page) => page.mouse.up() });
    } else if (action === 'click' || action === 'down' || action === 'move') {
      const { x, y } = position(0);
      sequence.push({ ms, async apply(page) {
        if (action === 'click') return page.mouse.click(x, y);
        await page.mouse.move(x, y);
        if (action === 'down') await page.mouse.down();
      } });
    } else if (action === 'touchstart' || action === 'touchmove' || action === 'touchend') {
      if (!touch) throw new Error(`Invalid --input "${token}". Add --touch for touch gestures.`);
      const id = Number(args[0]);
      if (!/^\d+$/.test(args[0] ?? '') || id > 0x7fffffff || (action === 'touchend' && args.length !== 1)) {
        throw new Error(`Invalid --input "${token}". Use ${action}:id${action === 'touchend' ? '' : ':x:y'} with a non-negative integer finger id.`);
      }
      const previous = contacts.get(id);
      if (action === 'touchstart' ? previous : !previous) {
        throw new Error(`Invalid --input "${token}". Finger ${id} is ${previous ? 'already down' : 'not down'}.`);
      }
      const point = action === 'touchend' ? previous! : { id, ...position(1) };
      if (action === 'touchend') contacts.delete(id);
      else contacts.set(id, point);
      const type = action === 'touchstart' ? 'touchStart' : action === 'touchmove' ? 'touchMove' : 'touchEnd';
      sequence.push({ ms, async apply(_, cdp) {
        // Send only the changed finger. An empty touchEnd lifts every contact.
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [point] });
      } });
    } else if (action === 'press' || action === 'keydown' || action === 'keyup') {
      const key = args[0];
      if (!key || args.length !== 1) throw invalid();
      const method = action === 'press' ? 'press' : action === 'keydown' ? 'down' : 'up';
      sequence.push({ ms, apply: (page) => page.keyboard[method](key) });
    } else throw invalid();
  }
  return sequence;
}

/** Drive startup animations and timers too, without letting slow rendering advance the clock. */
async function begin(page: Page, gameUrl: string, host: string, timeout: number, protocol: boolean, touch: boolean, realtime = false) {
  if (!realtime) {
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
  }
  // The host module must have created the timeline before we poll it. Its game
  // iframe may still need timers to finish loading, so start ticking before load.
  await page.goto(host, { waitUntil: 'domcontentloaded', timeout });
  let loading = true;
  async function launch() {
    await page.waitForLoadState('load', { timeout });
    // A declared game may still be loading its engine. Only use the short
    // centre-click fallback probe for exports without a protocol version.
    const { hello, ready } = await waitForReady(page, timeout, protocol ? timeout : Math.min(timeout, 1000));
    if (hello === null) {
      const { width, height } = page.viewportSize()!;
      if (touch) await page.touchscreen.tap(width / 2, height / 2);
      else await page.mouse.click(width / 2, height / 2);
      return false;
    }
    if (ready === null) throw new Error('Game connected but did not send ready. Call ready() when input works.');
    if (!await startPlay(page, gameUrl, touch)) throw new Error('No gameplay-start. Start on a click or key and signal gameplayStart() before taking screenshots.');
    return true;
  }
  if (realtime) return launch();
  async function tick() {
    while (loading) {
      await page.waitForTimeout(16);
      if (loading) await page.clock.runFor(16);
    }
  }
  const [started] = await Promise.all([launch().finally(() => { loading = false; }), tick()]);
  return started;
}

function state(page: Page) {
  return page.evaluate(() => {
    const { timeline, startedAt } = (globalThis as typeof globalThis & {
      __kadrum: { timeline: { stage: string }[]; startedAt?: number };
    }).__kadrum;
    const start = timeline.findIndex(({ stage }) => stage === 'gameplay-start');
    const end = timeline.find(({ stage }, i) => stage === 'error' || stage === 'rejected' ||
      (i > start && (stage === 'gameplay-stop' || stage === 'complete')));
    return { elapsed: startedAt === undefined ? 0 : performance.now() - startedAt, end: end?.stage };
  });
}

/** Share one forward-only clock and contact sequence across all capture phases. */
async function seeker(page: Page, input: Control[], cdp: CDPSession) {
  const game = page.mainFrame().childFrames()[0]!;
  let { elapsed, end } = await state(page);
  let control = 0;
  return async (target: number) => {
    // Stop regularly on long seeks. Input and screenshot encoding don't spend game time.
    while (!end) {
      const action = input[control];
      const until = Math.min(target, action?.ms ?? target);
      if (elapsed < until) {
        const delta = Math.min(until - elapsed, 500);
        await page.clock.runFor(delta);
        elapsed += delta;
      } else if (action && action.ms <= target) {
        await action.apply(page, cdp);
        control++;
      } else break;
      end = (await state(page)).end;
    }
    if (!end) {
      // Wait two compositor ticks for a cross-origin WebGL surface without advancing game time.
      await game.evaluate('document.documentElement.animate(null, 1).finished.then(() => {})');
      end = (await state(page)).end;
    }
    return end;
  };
}

async function measure(page: Page, input: Control[], durationMs: number): Promise<Trace> {
  const cdp = await page.context().newCDPSession(page);
  // The host and the game iframe have different performance.timeOrigins.
  const { from, elapsed, readyMs } = await page.evaluate(() => {
    const now = performance.now();
    const { startedAt, timeline } = (globalThis as typeof globalThis & {
      __kadrum: { startedAt?: number; timeline: { stage: string; t: number }[] };
    }).__kadrum;
    const start = startedAt ?? now;
    return { from: performance.timeOrigin + start, elapsed: now - start, readyMs: timeline.find(e => e.stage === 'ready')?.t ?? null };
  });
  const origin = performance.now() - elapsed;
  async function until(ms: number) {
    // Absolute deadlines: dispatch latency must not accumulate between actions.
    const remaining = origin + ms - performance.now();
    if (remaining > 0) await page.waitForTimeout(Math.ceil(remaining));
  }
  for (const action of input) {
    if (action.ms > durationMs) break;
    await until(action.ms);
    await action.apply(page, cdp);
  }
  await until(durationMs);
  const { end } = await state(page);
  if (end) throw new Error(`Game reported ${end} in the real-time --perf replay. Try earlier --at times or adjust --input.`);
  const trace = await page.mainFrame().childFrames()[0]!.evaluate<Omit<Trace, 'from' | 'readyMs'>>('globalThis.__kadrumTrace');
  return { ...trace, from, readyMs };
}

function shotStats({ frames, from }: Trace, viewport: typeof listingSize, durationMs: number, touch: boolean) {
  const times: number[] = [], draws: number[] = [];
  let over33ms = 0;
  for (let i = 1; i < frames.length; i++) {
    const previous = frames[i-1]!.at, t = frames[i]!.at;
    if (previous < from || t > from + durationMs) continue;
    const dt = t - previous;
    if (dt > 1000 / 30) over33ms++;
    times.push(dt);
    draws.push(frames[i]!.draws);
  }
  const { width, height } = viewport;
  return {
    viewport: `${width}x${height}`, touch, durationMs, intervals: times.length, over33ms,
    frameMs: distribution(times), drawCalls: distribution(draws),
  };
}

/** Run named segments without touching the export, including on budget failure. */
export async function routes(dir: string, script: string, output: string, timeoutMs: number) {
  if (!output) throw new Error('Route evidence requires --output.');
  const route = routeScript(await readFile(script, 'utf8'));
  const devices = route.devices.map(device => {
    const contacts = new Map<number, { id: number; x: number; y: number }>();
    const actions: Control[] = [];
    for (const { input, name, fromMs, durationMs } of route.segments) {
      const tokens = typeof input === 'string' ? input : input?.[device.name];
      if (!tokens) continue;
      for (const action of controls(tokens, device.size, device.touch, contacts)) {
        if (action.ms > durationMs) throw new Error(`Input after the end of ${name} on ${device.name}.`);
        action.ms += fromMs;
        actions.push(action);
      }
    }
    return { ...device, actions };
  });
  const source = await readManifest(dir);
  if (!source) throw new Error(`No ${MANIFEST_FILE} in ${dir}. Run: kadrum init ${dir}`);
  const entry = source.manifest.entry ?? 'index.html';
  if (!(await stat(join(dir, entry)).catch(() => null))?.isFile()) throw new Error(`Missing ${entry} in ${dir}. Check "entry" in ${MANIFEST_FILE}.`);
  const protocol = !!source.manifest.kadrum;
  await mkdir(output, { recursive: true });
  const staging = await mkdtemp(join(output, '.kadrum-'));
  const files: string[] = [];
  function save(name: string) {
    files.push(join(output, name));
    return join(staging, name);
  }
  try {
    const result = await withGame({ dir, entry }, async (browser, gameUrl, host) => {
      const runs = [];
      for (const [index, device] of devices.entries()) {
        const { name, viewport, touch, actions } = device;
        const options = { viewport: device.size, hasTouch: touch };
        const prefix = `${index + 1}-${viewport}`;
        const phases = route.phases.map((phase, i) => ({ ...phase, file: `${prefix}-${i + 1}.png` }));
        if (phases.length || route.mode === 'simulated') {
          const page = await browser.newPage(options);
          await begin(page, gameUrl, host, timeoutMs, protocol, touch);
          const cdp = await page.context().newCDPSession(page);
          const seek = await seeker(page, actions, cdp);
          for (const phase of phases) {
            const end = await seek(phase.ms);
            if (end) throw new Error(`${name}: game reported ${end} before phase ${phase.name}.`);
            const frame = await cdp.send('Page.captureScreenshot', { format: 'png' });
            await writeFile(save(phase.file), frame.data, 'base64');
          }
          if (route.mode === 'simulated' && phases.at(-1)?.ms !== route.durationMs) {
            const end = await seek(route.durationMs);
            if (end) throw new Error(`${name}: game reported ${end} before route end.`);
          }
          await page.close();
        }
        let trace: Trace | null = null;
        if (route.mode === 'realtime') {
          const live = await browser.newPage(options);
          await live.addInitScript({ content: meter });
          await begin(live, gameUrl, host, timeoutMs, protocol, touch, true);
          trace = await measure(live, actions, route.durationMs);
          await live.close();
        }
        const segments = route.segments.map(({ name, region, revisitOf, fromMs, durationMs, limits }) => ({
          name, region, ...(revisitOf && { revisitOf }), fromMs, durationMs,
          ...routeStats(trace, fromMs, durationMs, limits),
        }));
        const renderer = trace?.renderer ?? null;
        const backend = !trace ? 'simulated' : !trace.frames.some(frame => frame.webgl) ? 'no-webgl' :
          !renderer ? 'unknown' : /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) ? 'software-webgl' : 'webgl';
        runs.push({
          device: name, viewport, touch, backend, renderer,
          readyMs: trace?.readyMs ?? null, firstInputMs: trace?.firstInputMs ?? null, phases, segments,
        });
      }
      const page = await browser.newPage();
      for (const [i, run] of runs.entries()) {
        for (let j = 0; j < run.phases.length; j += 5) {
          const panels = run.phases.slice(j, j + 5).map(phase => ({
            path: join(staging, phase.file), label: `${phase.name} · ${phase.ms} ms`,
          }));
          await sheet(page, panels, save(`contact-${i + 1}-${1 + j / 5}.png`));
        }
      }
      for (const [i, { reference, images, phase }] of route.comparisons.entries()) {
        const ref = { path: resolve(dirname(script), reference), label: `Reference · ${basename(reference)}` };
        const panels: Panel[] = [];
        if (phase) {
          for (const run of runs) {
            const { file } = run.phases.find(p => p.name === phase)!;
            panels.push({ path: join(staging, file), label: `${run.device} · ${run.viewport} · ${phase}` });
          }
        }
        for (const image of images ?? []) panels.push({ path: resolve(dirname(script), image), label: basename(image) });
        for (let j = 0; j < panels.length; j += 4) {
          await sheet(page, [ref, ...panels.slice(j, j + 4)], save(`comparison-${i + 1}-${1 + j / 4}.png`));
        }
      }
      await page.close();
      const ok = runs.every(run => run.segments.every(segment => !segment.failures.length));
      return { ok, files, mode: route.mode, browser: browser.version(), handsetMeasurement: false, runs };
    });
    await writeFile(save('report.json'), JSON.stringify(result, null, 2) + '\n');
    for (const file of files) await rename(join(staging, basename(file)), file);
    return result;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function shots(dir: string, options: ShotsOptions = {}): Promise<ShotsResult> {
  const { count = 3, spanMs = 6000, timeoutMs = 15000, format = 'webp' } = options;
  const { at, output, touch = false } = options;
  if (at && options.count !== undefined) throw new Error('Choose --at for specific times or --count for automatic captures, not both.');
  if (at && (!at.length || at.some((t) => !Number.isSafeInteger(Math.round(t)) || t < 0))) {
    throw new Error('--at takes non-negative times in seconds, e.g. --at 5,60,110.');
  }
  if (at && !output && at.length > MAX_SCREENSHOTS) {
    throw new Error(`--at takes up to ${MAX_SCREENSHOTS} times for a listing. Use --output for more previews.`);
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_SCREENSHOTS) throw new Error(`--count must be an integer from 1 to ${MAX_SCREENSHOTS}.`);
  if (!Number.isFinite(spanMs) || spanMs <= 0) throw new Error('spanMs must be positive.');
  if (output === '' || (output && options.saveTo !== undefined)) throw new Error('Give --output a preview directory, without --save-to.');
  let viewport = listingSize;
  if (options.viewport !== undefined) {
    if (!output) throw new Error('Custom --viewport requires --output so listing covers stay 1280x720.');
    viewport = viewportSize(options.viewport);
  }
  const input = options.input === undefined ? [] : controls(options.input, viewport, touch);
  // Play forward once, but save each capture in its requested listing slot.
  const schedule = at?.map((ms, slot) => ({ ms, slot })).sort((a, b) => a.ms - b.ms);
  const source = await readManifest(dir);
  if (!source) throw new Error(`No ${MANIFEST_FILE} in ${dir}. Run: kadrum init ${dir}`);
  const entry = source.manifest.entry ?? 'index.html';
  if (!(await stat(join(dir, entry)).catch(() => null))?.isFile()) throw new Error(`Missing ${entry} in ${dir}. Check "entry" in ${MANIFEST_FILE}.`);
  const outputs = [{ root: dir, source }];
  if (options.saveTo !== undefined) {
    const root = options.saveTo;
    const original = root && await readManifest(root);
    if (!original || !source.manifest.id || original.manifest.id !== source.manifest.id) {
      throw new Error(`--save-to needs a static folder containing ${MANIFEST_FILE} with the same game id as ${dir}.`);
    }
    outputs.push({ root, source: original });
  }

  let skipped = 0;
  let stopped: string | undefined;
  let perf: ShotsResult['perf'];
  const capture = (save: (slot: number, data: string) => void | Promise<void>) => withGame({ dir, entry }, async (browser, gameUrl, host) => {
    const page = await browser.newPage({ viewport, hasTouch: touch });
    const started = await begin(page, gameUrl, host, timeoutMs, !!source.manifest.kadrum, touch);
    const cdp = await page.context().newCDPSession(page);
    const seek = await seeker(page, input, cdp);
    const previous: Pixels[] = [];
    const step = spanMs / count;
    let next = step;
    let captured = 0;
    let lastCapture = 0;
    while (schedule ? captured < schedule.length : captured < count && next <= spanMs * 2) {
      const shot = schedule?.[captured];
      const target = Math.round(shot?.ms ?? next);
      const end = await seek(target);
      if (end) {
        stopped = `Game reported ${end} before the ${target / 1000}s capture. Try earlier --at times or use --input to keep playing.`;
        if (at || !captured) throw new Error(stopped);
        break;
      }
      const frame = await cdp.send('Page.captureScreenshot', { format, quality: 88 });
      if (!at && count > 1) {
        const pixels = await thumbnail(page, format, frame.data);
        if (previous.some((p) => changedFraction(p, pixels, 1) < 0.005)) {
          skipped++;
          next += step / 2;
          continue;
        }
        previous.push(pixels);
      }
      await save(shot?.slot ?? captured, frame.data);
      lastCapture = target;
      captured++;
      next += step;
    }
    if (options.perf) {
      // Neither the stepped 16 ms clock nor screenshot encoding measures frame pacing.
      await page.close();
      const live = await browser.newPage({ viewport, hasTouch: touch });
      await live.addInitScript({ content: meter });
      await begin(live, gameUrl, host, timeoutMs, !!source.manifest.kadrum, touch, true);
      perf = shotStats(await measure(live, input, lastCapture), viewport, lastCapture, touch);
    }
    return started;
  });

  const result = (gameplayStart: boolean) => ({ skipped, gameplayStart, ...(stopped && { stopped }), ...(perf && { perf }) });
  if (output) {
    // Keep long preview sequences off the heap and existing files intact on a missed shot.
    const files: string[] = [];
    await mkdir(output, { recursive: true });
    const staging = await mkdtemp(join(output, '.kadrum-'));
    try {
      const gameplayStart = await capture((slot, data) => {
        files[slot] = join(output, `${viewport.width}x${viewport.height}-${slot + 1}.${format}`);
        return writeFile(join(staging, String(slot)), data, 'base64');
      });
      for (const [slot, file] of files.entries()) await rename(join(staging, String(slot)), file);
      return { files, ...result(gameplayStart) };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  // Capture once, preserve each manifest's own metadata and formatting.
  const frames: Buffer[] = [];
  const gameplayStart = await capture((slot, data) => { frames[slot] = Buffer.from(data, 'base64'); });
  const files = frames.map((_, i) => `screenshots/${i + 1}.${format}`);
  for (const { root, source } of outputs) {
    await mkdir(join(root, 'screenshots'), { recursive: true });
    for (const [i, frame] of frames.entries()) await writeFile(join(root, files[i]!), frame);
    await writeFile(join(root, MANIFEST_FILE), setJsonField(source.text, 'screenshots', files));
    const previous = source.manifest.screenshots;
    if (!Array.isArray(previous)) continue;
    for (const file of previous) {
      if (typeof file === 'string' && /^screenshots\/[1-6]\.(png|webp)$/.test(file) && !files.includes(file)) {
        await rm(join(root, file), { force: true });
      }
    }
  }
  return { files, ...result(gameplayStart) };
}

/** Compare 8x8 cells of the actual encoded frame without decoding full-size images in Node. */
async function thumbnail(page: Page, format: string, data: string): Promise<Pixels> {
  const png = await page.evaluate<string>(`(async () => {
    const img = new Image();
    img.src = 'data:image/${format};base64,${data}';
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth / 8;
    canvas.height = img.naturalHeight / 8;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(',')[1];
  })()`);
  return decodePng(Buffer.from(png, 'base64'));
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
