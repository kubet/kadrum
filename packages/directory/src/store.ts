import type { CheckResult } from '@kadrum/cli';
import { appendFile, cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

export type Device = 'desktop' | 'mobile' | 'tablet';

/** Funnel stages. See spec/metrics.md. */
export const STAGES = ['impression', 'outbound', 'launch', 'loaded', 'interactive', 'gameplay-start', 'continued', 'complete'] as const;
export type Stage = (typeof STAGES)[number];

export interface Release {
  digest: string;
  version: string;
  at: string;
  /** Entry HTML of this build. Absent in releases stored before it was recorded. */
  entry?: string;
  /** Manifest "screenshots": paths inside this build, served pinned under /sha256-<hex>/. */
  screenshots?: string[];
  /** Decimal install and whole-export bytes, including worker and listing weight. */
  size?: CheckResult['size'];
  check: { ok: boolean; errors: number; warnings: number };
  /** Signed record from the publisher: anyone can verify it binds the owner's name to this digest. */
  signed?: { release: import('@kadrum/cli').ReleaseRecord; sig: string };
}

export interface Creation {
  id: string;
  name: string;
  creator: string;
  /** Publishing key (base64url Ed25519) that owns `@owner/id`. Absent for entries an admin added. */
  owner?: string;
  kind: 'url' | 'build';
  /** One sentence, from the latest manifest. */
  description?: string;
  /** Values of the manifest's fixed category list, from the latest manifest. */
  categories?: string[];
  url?: string;
  entry?: string;
  sdk?: boolean;
  multiplayer?: string;
  input: string[];
  source?: string;
  license?: string;
  remixOf?: string;
  remixAllowed?: boolean;
  releases: Release[];
  health?: { ok: boolean; status: number | null; checkedAt: string };
  createdAt: string;
}

export interface Event {
  c: string;
  /** One page visit. */
  v: string;
  stage: Stage;
  t: number;
  build?: string;
  device: Device;
  source: string;
}

export class Store {
  creations = new Map<string, Creation>();
  events: Event[] = [];
  private writing = Promise.resolve();

  constructor(readonly dir: string, private readonly onCreationsChanged?: () => void) {}

  async load() {
    await mkdir(join(this.dir, 'builds'), { recursive: true });
    const list: Creation[] = await readFile(join(this.dir, 'creations.json'), 'utf8').then(JSON.parse, () => []);
    this.creations = new Map(list.map((c) => [c.id, c]));
    this.onCreationsChanged?.();
    const lines = await readFile(join(this.dir, 'events.jsonl'), 'utf8').catch(() => '');
    this.events = lines.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  }

  save(c: Creation) {
    // Serialize snapshots, not uploads. Never publish a new owner or invalidate a
    // listing until the complete replacement file is on disk.
    const previous = this.creations.get(c.id);
    const write = this.writing.then(async () => {
      if (this.creations.get(c.id) !== previous) {
        throw Object.assign(new Error(`"${c.id}" changed during save.`), { status: 409 });
      }
      const list = [...this.creations.values()];
      if (previous) list[list.indexOf(previous)] = c;
      else list.push(c);
      const file = join(this.dir, 'creations.json');
      const temp = `${file}.${crypto.randomUUID()}.tmp`;
      try {
        await writeFile(temp, JSON.stringify(list, null, 2), { flag: 'wx' });
        await rename(temp, file);
      } catch (error) {
        await rm(temp, { force: true });
        throw error;
      }
      this.creations.set(c.id, c);
      this.onCreationsChanged?.();
    });
    this.writing = write.catch(() => {});
    return write;
  }

  async record(events: Event[]) {
    this.events.push(...events);
    await appendFile(join(this.dir, 'events.jsonl'), events.map((e) => JSON.stringify(e) + '\n').join(''));
  }

  /** Copies an export into builds/<digest>/ so every release stays playable at its own URL. */
  async storeBuild(from: string, digest: string): Promise<string> {
    const to = join(this.dir, 'builds', digest.replace(':', '-'));
    // Dotfiles are judged inside the export only: `from` itself may sit under a dot-folder.
    await cp(from, to, { recursive: true, filter: (p) => !relative(from, p).split(/[\\/]/).some((s) => s.startsWith('.') && s.length > 1) });
    return to;
  }
}
