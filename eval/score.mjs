// Aggregates a results file per condition.
//   node eval/score.mjs eval/results/<file>.jsonl
// interventions / regressions are filled in by a reviewer (edit the JSONL), counted when present.
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('usage: node eval/score.mjs <results.jsonl>');
const runs = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
const fmt = (v, d = 2) => (v == null ? '—' : typeof v === 'number' ? v.toFixed(d) : v);

const groups = Object.groupBy(runs, (r) => r.condition);
console.log('| Condition | Runs | Accepted | Cost / accepted ($) | Median s to accept | Build-system changes | Interventions | Regressions |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|');
for (const [condition, rs] of Object.entries(groups)) {
  const ok = rs.filter((r) => r.accepted);
  const costs = rs.map((r) => r.costUsd).filter((c) => c != null);
  const costPer = ok.length && costs.length === rs.length ? costs.reduce((a, b) => a + b, 0) / ok.length : null;
  const sum = (k) => (rs.every((r) => r[k] == null) ? null : rs.reduce((n, r) => n + (r[k] ?? 0), 0));
  console.log(
    `| ${condition} | ${rs.length} | ${ok.length} (${Math.round((100 * ok.length) / rs.length)}%) | ${fmt(costPer)} | ${fmt(median(ok.map((r) => r.seconds)), 0)} | ${rs.filter((r) => r.buildChanges.length).length} | ${fmt(sum('interventions'), 0)} | ${fmt(sum('regressions'), 0)} |`,
  );
}
console.log('\nCost / accepted = total cost of every attempt ÷ accepted runs. "—" = missing data, not zero.');
const byGame = Object.groupBy(runs.filter((r) => !r.accepted), (r) => r.game);
for (const [game, rs] of Object.entries(byGame)) {
  const codes = Object.entries(Object.groupBy(rs.flatMap((r) => r.errors ?? ['no-check']), (c) => c)).map(([c, l]) => `${c}×${l.length}`);
  console.log(`stuck: ${game}: ${codes.join(', ')}`);
}
