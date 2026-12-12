import type { Metrics } from './metrics.js';
import type { Creation, Stage } from './store.js';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CSS = `
:root{color-scheme:light dark;--fg:#111;--bg:#fafafa;--mute:#666;--line:#ddd}
@media(prefers-color-scheme:dark){:root{--fg:#eee;--bg:#111;--mute:#999;--line:#333}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;color:var(--fg);background:var(--bg)}
main{max-width:960px;margin:0 auto;padding:24px}a{color:inherit}h1{font-size:22px;margin:0 0 16px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.card{border:1px solid var(--line);border-radius:8px;padding:14px;text-decoration:none;display:block}
.mute{color:var(--mute);font-size:13px}.bad{color:#c33}.ok{color:#2a2}
.stage{aspect-ratio:16/9;background:#000;border-radius:8px;display:grid;place-items:center;overflow:hidden}
.stage iframe{border:0;width:100%;height:100%}button{font:inherit;padding:10px 20px;border-radius:6px;border:0;cursor:pointer}
table{border-collapse:collapse;width:100%;margin:8px 0 20px}td,th{border-bottom:1px solid var(--line);padding:4px 8px;text-align:left}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}`;

const layout = (title: string, body: string) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style>
<main>${body}</main><script type="module" src="/assets/client.js"></script></html>`;

const health = (c: Creation) => {
  const r = c.releases.at(-1);
  if (c.kind === 'build' && r) return r.check.ok ? '<span class="ok">check passed</span>' : `<span class="bad">${r.check.errors} check error(s)</span>`;
  if (c.health) return c.health.ok ? '<span class="ok">reachable</span>' : `<span class="bad">unreachable (${c.health.status ?? 'no response'})</span>`;
  return '<span class="mute">not checked</span>';
};

export function listPage(creations: Creation[]): string {
  const cards = creations
    .map(
      (c) => `<a class="card" href="/c/${esc(c.id)}" data-creation="${esc(c.id)}">
<strong>${esc(c.name)}</strong><div class="mute">${esc(c.creator)} · ${c.kind === 'url' ? 'external' : 'hosted'}${c.input.length ? ` · ${esc(c.input.join(', '))}` : ''}</div>
<div class="mute">${health(c)}${c.multiplayer ? ' · multiplayer' : ''}${c.remixOf ? ` · remix of ${esc(c.remixOf)}` : ''}</div></a>`,
    )
    .join('');
  return layout('Kadrum', `<h1>Kadrum</h1><div class="grid">${cards || '<p class="mute">No creations yet.</p>'}</div>`);
}

const STAGE_LABEL: Record<Stage, string> = {
  impression: 'Listing seen',
  outbound: 'Clicked out to play',
  launch: 'Launch requested',
  loaded: 'Frame loaded',
  interactive: 'Interactive',
  'gameplay-start': 'Gameplay started',
  continued: 'Played 60 s+',
  complete: 'Completed',
};

function funnelTable(m: Metrics): string {
  const rows = (Object.keys(STAGE_LABEL) as Stage[])
    .map((s) => {
      const v = m.overall.stages[s];
      return `<tr><td>${STAGE_LABEL[s]}</td><td class="n">${v === null ? '<span class="mute">unknown</span>' : v}</td></tr>`;
    })
    .join('');
  const segments = (name: string, groups: Record<string, { n: number }>) =>
    Object.entries(groups)
      .map(([g, f]) => `${esc(g)} (n=${f.n})`)
      .join(', ') || 'none';
  const lti = m.launchToInteractive;
  return `<table><tr><th>Stage</th><th class="n">Visits (n=${m.overall.n})</th></tr>${rows}</table>
<p class="mute">Launch to interactive: ${lti.n ? `p50 ${lti.p50} ms, p95 ${lti.p95} ms (n=${lti.n})` : 'no samples'}<br>
Devices: ${segments('device', m.device)}<br>Sources: ${segments('source', m.source)}<br>Builds: ${segments('build', m.build)}</p>`;
}

export function creationPage(c: Creation, m: Metrics, gameOrigin: string, remixes: Creation[], sessions: unknown[] | null): string {
  const latest = c.releases.at(-1);
  const play =
    c.kind === 'build' && latest
      ? `<div class="stage" data-play="${esc(`${gameOrigin}/${latest.digest.replace(':', '-')}/${c.entry}`)}" data-id="${esc(c.id)}" data-build="${esc(latest.digest)}"><button data-launch>Play</button></div>`
      : `<p><a href="${esc(c.url)}" rel="noopener" target="_blank" data-outbound="${esc(c.id)}">Play on ${esc(new URL(c.url!).hostname)}</a></p>`;
  const releases = c.releases
    .map((r) => `<tr><td>${esc(r.version)}</td><td><code>${esc(r.digest.slice(0, 19))}</code></td><td>${esc(r.at.slice(0, 10))}</td><td>${r.check.ok ? 'pass' : `${r.check.errors} error(s)`}</td></tr>`)
    .reverse()
    .join('');
  const facts = [
    `by ${esc(c.creator)}`,
    c.input.length ? `controls: ${esc(c.input.join(', '))}` : 'controls: not declared',
    c.source ? `<a href="${esc(c.source)}">source</a>${c.license ? ` (${esc(c.license)})` : ''}` : 'source: not published',
    c.remixOf ? `remix of <a href="/c/${esc(c.remixOf)}">${esc(c.remixOf)}</a>` : '',
    c.remixAllowed ? 'remixing allowed' : '',
    remixes.length ? `remixed by ${remixes.map((r) => `<a href="/c/${esc(r.id)}">${esc(r.name)}</a>`).join(', ')}` : '',
  ].filter(Boolean);
  const live =
    sessions === null
      ? ''
      : `<h2>Live sessions</h2><p>${sessions.length ? `${sessions.length} open` : '<span class="mute">none right now</span>'}</p>`;
  return layout(
    c.name,
    `<p><a href="/">← all</a></p><h1>${esc(c.name)}</h1><p class="mute">${facts.join(' · ')}</p>${play}
<p class="mute">${health(c)}</p>${live}
${c.releases.length ? `<h2>Releases</h2><table><tr><th>Version</th><th>Build</th><th>Date</th><th>Check</th></tr>${releases}</table>` : ''}
<h2>Audience</h2>${funnelTable(m)}`,
  );
}
