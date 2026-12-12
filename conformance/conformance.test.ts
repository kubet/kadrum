import { connect as referenceHost } from '@kadrum/host';
import { validateManifest } from '@kadrum/cli';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS, no types on purpose
import { connect as independentHost } from './independent-host/host.js';
import { tick } from '../test/memory.js';

const dir = new URL('./', import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(new URL(p, dir), 'utf8'));

describe('manifests', () => {
  const expected: Record<string, { code: string; path: string }[]> = read('manifests/expected.json');
  for (const [file, issues] of Object.entries(expected)) {
    it(file, () => {
      const { errors } = validateManifest(read(`manifests/${file}`));
      if (file.startsWith('valid/')) expect(errors).toEqual([]);
      else for (const i of issues) expect(errors).toContainEqual(expect.objectContaining(i));
    });
  }
});

type Step = { game?: unknown; host?: Record<string, unknown>; control?: string; none?: boolean; wait?: number };
type Method = { returns?: unknown; throws?: string; delay?: number };
type Spec = { description: string; host: { providers: Record<string, Record<string, Method>>; controls?: string[] }; steps: Step[] };

const hosts = { '@kadrum/host': referenceHost, 'independent-host': independentHost } as const;
const transcripts = readdirSync(new URL('protocol/', dir)).filter((f) => f.endsWith('.json'));

for (const [name, connect] of Object.entries(hosts)) {
  describe(`protocol transcripts: ${name}`, () => {
    for (const file of transcripts) {
      const spec: Spec = read(`protocol/${file}`);
      it(`${file}: ${spec.description}`, async () => {
        const providers = Object.fromEntries(
          Object.entries(spec.host.providers).map(([cap, methods]) => [
            cap,
            Object.fromEntries(
              Object.entries(methods).map(([m, d]) => [
                m,
                () => {
                  if (d.throws) throw new Error(d.throws);
                  return d.delay ? new Promise((r) => setTimeout(() => r(d.returns), d.delay)) : d.returns;
                },
              ]),
            ),
          ]),
        );
        const outbox: unknown[] = [];
        let deliver: (m: unknown) => void = () => {};
        const session = (connect as typeof referenceHost)(
          { send: (m) => outbox.push(structuredClone(m)), listen: (f) => ((deliver = f as typeof deliver), () => {}) },
          { providers, ...(spec.host.controls ? { controls: spec.host.controls as never } : {}) },
        );
        for (const step of spec.steps) {
          if (step.game) {
            deliver(step.game);
            await tick();
          } else if (step.wait) {
            await new Promise((r) => setTimeout(r, step.wait));
          } else if (step.control) {
            session.control(step.control as never);
            await tick();
          } else if (step.host) {
            expect(outbox.shift(), JSON.stringify(step.host)).toMatchObject(step.host);
          } else if (step.none) {
            expect(outbox).toEqual([]);
          }
        }
        expect(outbox).toEqual([]);
      });
    }
  });
}
