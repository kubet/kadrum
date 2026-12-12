// New-game eval: an agent makes a game from a one-paragraph brief; Kadrum's checker and a play probe judge it.
//   node eval/run.mjs [--only <task>[:<condition>]] [--attempts 1] [--parallel 3] [--dry-run]
// Conditions: "kadrum" (CLI + skill on PATH), "bare" (requirements and protocol spec as text, no tools).
// Results: eval/results/<stamp>/<task>--<condition>--<n>/ with the game, transcript, check.json, screenshots.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { probe } from './probe.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = join(root, 'packages/cli/dist/bin.js');
const { values: o } = parseArgs({
  options: { only: { type: 'string' }, attempts: { type: 'string', default: '1' }, parallel: { type: 'string', default: '3' }, 'dry-run': { type: 'boolean' } },
});
const cfg = JSON.parse(readFileSync(join(root, 'eval/tasks.json'), 'utf8'));
// The agent command comes from the environment, so no agent or model name is written into the repo.
// It must take the prompt as its last argument and print its transcript as JSON lines.
cfg.agent.command = (process.env.KADRUM_EVAL_AGENT ?? '').trim().split(/\s+/).filter(Boolean);
if (!cfg.agent.command.length) {
  console.error('Set KADRUM_EVAL_AGENT to the agent command, e.g. KADRUM_EVAL_AGENT="my-agent -p --mode json"');
  process.exit(2);
}
const [onlyTask, onlyCond] = (o.only ?? '').split(':');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = join(root, 'eval/results', stamp);
// Games are made outside the repo so agents can't read Kadrum's sources or earlier results.
const work = join(process.env.KADRUM_EVAL_DIR ?? join(tmpdir(), 'kadrum-eval'), stamp);

// The kadrum condition gets exactly one tool on PATH; the bare condition gets none. Both get node and system tools.
const tools = join(work, '.tools');
mkdirSync(tools, { recursive: true });
writeFileSync(join(tools, 'kadrum'), `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`);
chmodSync(join(tools, 'kadrum'), 0o755);
const basePath = [dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].join(':');

const spec = ['spec/host-protocol.md', 'spec/manifest.md'].map((f) => readFileSync(join(root, f), 'utf8')).join('\n\n---\n\n');
const GOAL = `It must run from one static folder (index.html at its root, relative paths, no network): top-level, embedded in a Kadrum host on another origin, and installed as an offline app (PWA) on phones and desktops. Play starts on a tap/click or Space/Enter. Work without asking questions.`;
const prompts = {
  kadrum: (t) => `Make this browser game in the current folder, which is empty:\n\n${t.brief}\n\n${GOAL}\nUse the \`kadrum\` CLI: \`kadrum skill\` prints the guide, \`kadrum new .\` starts the game. You are done when \`kadrum check . --profile kadrum,pwa --run --play\` passes and the game is fun to play for a minute.`,
  bare: (t) => `Make this browser game in the current folder, which is empty:\n\n${t.brief}\n\n${GOAL}\nInclude a kadrum.json manifest and speak the Kadrum host protocol (call ready, gameplay-start/stop, complete; honour pause/resume/mute/unmute). Write the protocol client yourself from the spec below. Make the game installable (web manifest with 192 and 512 px PNG icons, service worker that precaches every file). The game should be fun to play for a minute.\n\n${spec}`,
};

// Resolved with this process's PATH: the agent itself runs with the restricted one.
const agentBin = execFileSync('/usr/bin/which', [cfg.agent.command[0]]).toString().trim();

function runAgent(cwd, prompt, env, minutes, transcript) {
  return new Promise((resolve) => {
    const [, ...args] = cfg.agent.command;
    const cmd = agentBin;
    const started = Date.now();
    const child = spawn(cmd, [...args, prompt], { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = [];
    child.stdout.on('data', (d) => log.push(d));
    child.stderr.on('data', (d) => log.push(d));
    let killed = false;
    const kill = (sig) => { try { process.kill(-child.pid, sig); } catch {} };
    const deadline = setTimeout(() => { killed = true; kill('SIGTERM'); setTimeout(() => kill('SIGKILL'), 10_000).unref(); }, minutes * 60_000);
    child.on('error', (e) => log.push(Buffer.from(`spawn failed: ${e.message}\n`)));
    child.on('close', (code) => {
      clearTimeout(deadline);
      kill('SIGKILL'); // stray descendants (dev servers, browsers)
      const text = Buffer.concat(log).toString();
      writeFileSync(transcript, text);
      let tokens = 0, cost = 0, turns = 0;
      for (const line of text.split('\n')) {
        if (!line.startsWith('{"type":"message_end"')) continue;
        const m = JSON.parse(line).message;
        if (m?.role !== 'assistant' || !m.usage) continue;
        turns++;
        tokens += m.usage.totalTokens ?? 0;
        cost += m.usage.cost?.total ?? 0;
      }
      resolve({ code, killed, seconds: Math.round((Date.now() - started) / 1000), tokens, cost: Number(cost.toFixed(4)), turns });
    });
  });
}

function sh(cmd, args, cwd) {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { cwd });
    let stdout = '';
    c.stdout.on('data', (d) => (stdout += d));
    c.on('close', (code) => resolve({ code, stdout }));
  });
}

async function attempt(task, condition, n) {
  const name = `${task.id}--${condition}--${n}`;
  const dir = join(work, name);
  const evidence = join(out, name);
  mkdirSync(dir, { recursive: true });
  mkdirSync(evidence, { recursive: true });
  const env = { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR ?? tmpdir(), LANG: 'en_US.UTF-8', PATH: condition === 'kadrum' ? `${tools}:${basePath}` : basePath };
  const agent = await runAgent(dir, prompts[condition](task), env, cfg.agent.minutes, join(evidence, 'transcript.jsonl'));
  const check = await sh(process.execPath, [cli, 'check', dir, '--profile', 'kadrum,pwa', '--run', '--play', '--timeout', '30000', '--json'], root);
  writeFileSync(join(evidence, 'check.json'), check.stdout);
  let r = null;
  try { r = JSON.parse(check.stdout); } catch {}
  const rt = r?.runtime;
  const play = await probe(dir, evidence).catch((e) => ({ error: e.message, moved: false }));
  await sh('cp', ['-R', dir, join(evidence, 'game')], root);
  const gates = {
    check: !!r?.ok,
    readyBothHosts: rt?.embedded?.ready != null && rt?.independent?.ready != null,
    gameplayBothHosts: rt?.embedded?.gameplayStart != null && rt?.independent?.gameplayStart != null,
    installable: rt?.pwa?.installable === true,
    offline: rt?.pwa?.offlineLoad != null,
    respondsToInput: !!play.moved,
  };
  const row = {
    name, task: task.id, condition, attempt: n, accepted: Object.values(gates).every(Boolean), gates, agent,
    errors: (r?.diagnostics ?? []).filter((d) => d.severity === 'error').map((d) => d.code),
    files: r?.files ?? null, bytes: r?.size?.total ?? null,
  };
  writeFileSync(join(out, 'results.jsonl'), JSON.stringify(row) + '\n', { flag: 'a' });
  console.log(`${row.accepted ? 'accepted' : 'rejected'}  ${name}  ${agent.seconds}s  ${agent.tokens} tok  ${Object.entries(gates).filter(([, v]) => !v).map(([k]) => k).join(' ')}`);
  return row;
}

const jobs = [];
for (const task of cfg.tasks) {
  if (onlyTask && task.id !== onlyTask) continue;
  for (const condition of cfg.conditions) {
    if (onlyCond && condition !== onlyCond) continue;
    for (let n = 1; n <= Number(o.attempts); n++) jobs.push([task, condition, n]);
  }
}
if (o['dry-run']) {
  for (const [t, c, n] of jobs) console.log(`${t.id}--${c}--${n}`);
  process.exit(0);
}
mkdirSync(out, { recursive: true });
console.log(`${jobs.length} run(s), ${o.parallel} at a time\nwork     ${work}\nresults  ${out}`);
const rows = [];
const queue = [...jobs];
await Promise.all(Array.from({ length: Number(o.parallel) }, async () => {
  while (queue.length) rows.push(await attempt(...queue.shift()));
}));

const table = ['| Condition | Runs | Accepted | Median minutes | Median tokens | Most common failure |', '|---|---:|---:|---:|---:|---|'];
for (const c of cfg.conditions) {
  const rs = rows.filter((r) => r.condition === c);
  if (!rs.length) continue;
  const med = (xs) => xs.sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  const fails = rs.flatMap((r) => Object.entries(r.gates).filter(([, v]) => !v).map(([k]) => k));
  const top = Object.entries(fails.reduce((m, f) => ((m[f] = (m[f] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0];
  table.push(`| ${c} | ${rs.length} | ${rs.filter((r) => r.accepted).length} | ${(med(rs.map((r) => r.agent.seconds)) / 60).toFixed(1)} | ${med(rs.map((r) => r.agent.tokens))} | ${top ? `${top[0]} (${top[1]})` : '—'} |`);
}
writeFileSync(join(out, 'summary.md'), table.join('\n') + '\n');
console.log('\n' + table.join('\n'));
