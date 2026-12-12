// Runs the pilot matrix: games × conditions × attempts. One JSON line per run.
//   node eval/run.mjs [--only <game>[:<condition>]] [--attempts n] [--dry-run]
//   node eval/run.mjs --agent reference     apply eval/reference/*.patch instead of an agent: tests the harness, costs nothing
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const { values: o } = parseArgs({
  options: {
    only: { type: 'string' },
    'dry-run': { type: 'boolean' },
    config: { type: 'string', default: 'eval/pilot.json' },
    agent: { type: 'string' },
    attempts: { type: 'string' },
  },
});
const cfg = JSON.parse(readFileSync(resolve(root, o.config), 'utf8'));
const attempts = Number(o.attempts ?? cfg.attempts);
const references = JSON.parse(readFileSync(join(root, 'eval/reference/references.json'), 'utf8'));
const cli = join(root, 'packages/cli/dist/bin.js');
const sdk = join(root, 'packages/sdk/dist/kadrum.min.js');
if (!existsSync(cli) || !existsSync(sdk)) throw new Error('Run `pnpm build` first.');

const out = join(root, 'eval/results', `${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
mkdirSync(join(root, 'eval/results'), { recursive: true });
const [onlyGame, onlyCond] = (o.only ?? '').split(':');
// Outside this repo, so agents cannot read Kadrum's own files (skills/, CLAUDE.md, package.json) by walking up.
const scratch = process.env.KADRUM_EVAL_DIR ?? join(tmpdir(), 'kadrum-eval');
if (resolve(scratch).startsWith(root)) throw new Error('KADRUM_EVAL_DIR must be outside the Kadrum repo.');

const sh = (cmd, cwd) => spawnSync('sh', ['-c', cmd], { cwd, encoding: 'utf8', maxBuffer: 64e6 });
const hash = (p) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);

function checkout(game) {
  const cache = join(scratch, 'cache', game.id);
  if (!existsSync(cache)) sh(`git clone --quiet ${game.repo} ${cache}`, root);
  return cache;
}

function runAgent(command, cwd, env, minutes) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(command[0], command.slice(1), { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', () => {});
    const timer = setTimeout(() => child.kill('SIGTERM'), minutes * 60_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ code, seconds: (Date.now() - started) / 1000, stdout });
    });
    child.on('error', (e) => done({ code: -1, seconds: 0, stdout: String(e) }));
  });
}

for (const game of cfg.games) {
  if (onlyGame && game.id !== onlyGame) continue;
  for (const [condition, c] of Object.entries(cfg.conditions)) {
    if (onlyCond && condition !== onlyCond) continue;
    if (o.agent === 'reference' && !references[game.id]) {
      console.log(`- ${game.id}: no reference integration, skipped`);
      break;
    }
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const run = `${game.id}--${condition.replace(/\+/g, '_')}--${attempt}`;
      if (o['dry-run']) {
        console.log(run);
        continue;
      }
      const repo = join(scratch, 'work', run);
      rmSync(repo, { recursive: true, force: true });
      sh(`git clone --quiet --no-checkout ${checkout(game)} ${repo} && git -C ${repo} checkout --quiet ${game.commit}`, root);
      const cwd = join(repo, game.dir);
      const before = Object.fromEntries(cfg.buildFiles.map((f) => [f, hash(join(cwd, f))]));

      // Context every condition gets: the spec and the SDK file.
      cpSync(join(root, 'spec'), join(cwd, '.kadrum/spec'), { recursive: true });
      cpSync(sdk, join(cwd, '.kadrum/kadrum.min.js'));
      if (c.skill) cpSync(join(root, 'skills/kadrum'), join(cwd, cfg.agent.skillDir), { recursive: true });
      const bin = join(repo, '.kadrum-bin');
      mkdirSync(bin, { recursive: true });
      if (c.checker) {
        writeFileSync(join(bin, 'kadrum'), `#!/bin/sh\nexec node ${JSON.stringify(cli)} "$@"\n`);
        chmodSync(join(bin, 'kadrum'), 0o755);
      }
      sh('git add -A && git -c user.name=eval -c user.email=eval@localhost commit --quiet -m context', repo);

      const prompt = cfg.prompt.replace('{export}', game.export);
      const command = cfg.agent.command.map((a) => a.replace('{prompt}', prompt));
      const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
      console.log(`▶ ${run}`);
      const agent = o.agent === 'reference' ? applyReference(game.id, repo) : await runAgent(command, cwd, env, cfg.budget.minutes);
      let cost = null;
      try {
        cost = JSON.parse(agent.stdout)[cfg.agent.costField] ?? null;
      } catch {}

      // Acceptance always uses the checker, whatever the condition.
      const build = game.build ? sh(game.build, cwd) : { status: 0, stderr: '' };
      const exportDir = join(cwd, game.export);
      const check = build.status === 0 ? sh(`node ${JSON.stringify(cli)} check ${JSON.stringify(exportDir)} --play --timeout 30000 --json`, root) : null;
      let result = null;
      try {
        result = check ? JSON.parse(check.stdout) : null;
      } catch {}
      const rt = result?.runtime;
      // Release gate: passes checks, and reaches ready in both @kadrum/host and the independent host.
      const accepted = !!result?.ok && rt?.embedded?.ready != null && rt?.independent?.ready != null;
      let buildChanges = cfg.buildFiles.filter((f) => hash(join(cwd, f)) !== before[f]);
      if (buildChanges.includes('package.json') && onlySdkAdded(cwd)) buildChanges = buildChanges.filter((f) => !LOCKS.has(f));
      const diffStat = sh('git add -A && git diff --cached --shortstat HEAD', repo).stdout.trim(); // includes new files

      const line = {
        run, game: game.id, stack: game.stack, condition, attempt,
        accepted, costUsd: cost, seconds: agent.seconds, agentExit: agent.code,
        buildOk: build.status === 0, errors: result?.diagnostics?.filter((d) => d.severity === 'error').map((d) => d.code) ?? null,
        ready: rt?.embedded?.ready ?? null, independentReady: rt?.independent?.ready ?? null, gameplayStart: rt?.embedded?.gameplayStart ?? null,
        buildChanges, diffStat,
        interventions: null, regressions: null,
      };
      appendFileSync(out, JSON.stringify(line) + '\n');
      console.log(`  ${accepted ? 'accepted' : 'rejected'}  $${cost ?? '?'}  ${Math.round(agent.seconds)}s  ${buildChanges.join(',')}`);
    }
  }
}
if (!o['dry-run']) console.log(`results: ${out}\nscore:   node eval/score.mjs ${out}`);

function applyReference(id, repo) {
  const started = Date.now();
  const ref = references[id];
  const patch = sh(`git apply --whitespace=nowarn ${JSON.stringify(join(root, 'eval/reference', `${id}.patch`))}`, repo);
  for (const [from, to] of ref.copy ?? []) cpSync(join(repo, from), join(repo, to));
  for (const to of ref.sdk ?? []) cpSync(join(root, 'packages/sdk/dist', to.endsWith('.d.ts') ? 'kadrum.min.d.ts' : 'kadrum.min.js'), join(repo, to));
  return { code: patch.status, seconds: (Date.now() - started) / 1000, stdout: patch.stderr };
}

// Adding @kadrum/sdk (and the lockfile update it causes) is the one allowed dependency change.
const LOCKS = new Set(['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock']);
function onlySdkAdded(cwd) {
  try {
    const a = JSON.parse(sh('git show HEAD:./package.json', cwd).stdout);
    const b = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
    for (const k of ['dependencies', 'devDependencies']) {
      if (!b[k]) continue;
      delete b[k]['@kadrum/sdk'];
      if (!a[k] && !Object.keys(b[k]).length) delete b[k];
    }
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
