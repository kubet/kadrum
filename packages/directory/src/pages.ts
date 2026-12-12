import type { Metrics } from './metrics.js';
import { darkThemeColor, themeColor } from './pwa.js';
import type { Creation, Stage } from './store.js';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CSS = `
:root{color-scheme:light;--bg:${themeColor};--surface:#fff;--fg:#211933;--mute:#5e566d;--line:#dcd6e9;--control:#827694;--soft:#ece6ff;--accent:#5732c9;--on-accent:#fff;--ok:#176449;--bad:#a42c39}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:${darkThemeColor};--surface:#201c2b;--fg:#f4efff;--mute:#bcb2cd;--line:#3e344f;--control:#8c7ea8;--soft:#32234f;--accent:#c7afff;--on-accent:#211238;--ok:#87d9b8;--bad:#ff9ea9}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:.2em}
a:focus-visible,button:focus-visible,iframe:focus-visible{outline:3px solid var(--accent);outline-offset:4px}
h1,h2,h3,p,dl,dd{margin:0}
h1,h2,h3{line-height:1.04;letter-spacing:-.045em}
h2{font-size:clamp(1.7rem,4vw,2.4rem)}
button{font:inherit;cursor:pointer}
button:disabled{cursor:default}
.wrap{width:min(100% - 40px,1120px);margin-inline:auto}
.masthead{border-bottom:1px solid var(--line)}
.masthead .wrap,.nav,.brand{display:flex;align-items:center}
.masthead .wrap{min-height:64px;justify-content:space-between;gap:12px}
.brand{gap:9px;font-size:1.2rem;font-weight:800;letter-spacing:-.05em}
.brand img{width:30px;height:30px;border-radius:7px}
.nav{gap:clamp(12px,4vw,26px);font-size:.875rem;font-weight:650}
.nav a,.brand{text-decoration:none}
.nav a:hover{text-decoration:underline}
.kicker{color:var(--accent);font:700 .75rem/1.4 ui-monospace,monospace;letter-spacing:.13em;text-transform:uppercase}
.mute{color:var(--mute)}
.hero{display:grid;align-items:center;gap:28px;padding-block:38px 34px;border-bottom:1px solid var(--line)}
.hero h1{font-size:clamp(2.35rem,7.3vw,4.7rem);margin-block:10px 14px;letter-spacing:-.04em;word-spacing:.045em}
.hero h1 span{display:block;color:var(--accent)}
.hero p:not(.kicker){max-width:49ch;font-size:clamp(1rem,2vw,1.125rem)}
.hero-art{display:none;width:100%;max-width:336px;justify-self:end}
.section{padding-block:26px 28px}
.section h2{margin-bottom:16px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
.card{display:flex;flex-direction:column;min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:16px;text-decoration:none}
.card:hover{border-color:var(--accent)}
.card:hover h3{text-decoration:underline;text-underline-offset:.15em}
.art{display:grid;place-items:center;position:relative;isolation:isolate;overflow:hidden;background:radial-gradient(circle,#ffffff30 1px,transparent 1.5px) center/14px 14px,var(--tile)}
.art svg{width:72px;height:72px;fill:var(--tile-ink);filter:drop-shadow(6px 6px 0 #120b362f)}
.art img{position:absolute;width:72px;height:72px;object-fit:contain}
.art img:not([hidden])+svg{visibility:hidden}
.card-art{aspect-ratio:2.2/1;border-radius:15px 15px 0 0}
.card-info{padding:16px;display:grid;gap:10px;flex:1}
.card h3{font-size:1.5rem}
.byline{font-size:.875rem;color:var(--mute);margin-top:3px}
.controls{font-size:.875rem}
.chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.chip{display:inline-flex;align-items:baseline;gap:6px;width:fit-content;padding:3px 8px;border-radius:6px;background:var(--soft);color:var(--fg);font-size:.75rem;font-weight:650}
.chip.ok{color:var(--ok);background:var(--bg)}
.chip.bad{color:var(--bad);background:var(--bg)}
.chip.mute{color:var(--mute);background:var(--bg)}
.health::before{content:'';width:6px;height:6px;background:currentColor;border-radius:50%;flex:none;align-self:center}
.make{padding:22px;border:1px solid var(--line);border-radius:16px;background:var(--soft);margin-bottom:34px;display:grid;gap:16px}
.make h2{margin-block:6px 10px}
.commands{margin:0;padding:14px 16px;background:var(--surface);border:1px solid var(--line);border-radius:10px;list-style:none;display:grid;gap:6px}
.commands span{white-space:nowrap}
code{font: .85em/1.5 ui-monospace,monospace}
.detail{max-width:960px;padding-block:20px 34px}
.back{display:inline-block;font-size:.875rem;font-weight:650;color:var(--accent);margin-bottom:10px}
.detail h1{font-size:clamp(2.2rem,6vw,4rem);margin-bottom:14px}
.player{background:var(--surface);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.stage{position:relative;aspect-ratio:16/9;display:grid;place-items:center;background:#171125;min-height:0}
.stage iframe{position:absolute;inset:0;border:0;width:100%;height:100%}
.stage iframe:focus-visible{outline-offset:-4px}
.stage-cover{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;background:radial-gradient(circle,#433078,#211633 58%,#171125 100%)}
.stage-cover::before{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,#ffffff28 1px,transparent 1.5px) center/18px 18px;mask-image:radial-gradient(ellipse,#000,transparent 78%)}
.stage-cover>*{position:relative}
.stage-art{width:clamp(48px,9vw,100px);aspect-ratio:1;border-radius:14px}
.stage-art svg,.stage-art img{width:62%;height:62%}
.player-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;font-size:.875rem}
.player:fullscreen{display:flex;flex-direction:column;border:0;border-radius:0}
.player:fullscreen .stage{flex:1;aspect-ratio:auto}
.button{display:inline-flex;gap:8px;align-items:center;justify-content:center;min-height:44px;padding:8px 14px;border:1px solid var(--control);border-radius:8px;background:var(--surface);color:var(--fg);text-decoration:none;font-weight:700}
.button svg{width:16px;height:16px;flex:none}
.button:hover{border-color:var(--accent)}
.button:disabled{color:var(--mute)}
.primary{background:var(--accent);color:var(--on-accent);border-color:transparent;padding-inline:20px}
.stage .primary{background:#e5d8ff;color:#211238}
.stage .primary:focus-visible{outline-color:#e5d8ff}
.stage .primary:hover{background:#fff}
.outbound{padding:18px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
.info{border-bottom:1px solid var(--line);padding-block:22px}
.info h2{margin-bottom:14px}
.player-actions{display:flex;gap:8px;flex-wrap:wrap}.player-actions a.button{text-decoration:none}
.facts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 16px;align-items:baseline}
.facts dt{font-weight:650}
.facts a{color:var(--accent)}
table{border-collapse:collapse;width:100%;font-size:.875rem}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line)}
th:first-child,td:first-child{padding-left:0}
.releases table{table-layout:fixed}
.releases th{overflow-wrap:normal}
.releases th:nth-child(3){width:30%}
.n{text-align:right;font-variant-numeric:tabular-nums}
.segments{margin-top:12px;font-size:.875rem}
@media(min-width:740px){
  .hero{grid-template-columns:minmax(0,1fr) minmax(208px,31%);padding-block:40px 36px}
  .hero-art{display:block}
  .make{grid-template-columns:1fr 1.2fr;align-items:start;padding:24px}
  .details{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:32px}
  .audience{grid-column:1/-1}
}`;

const layout = (title: string, body: string, detail = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<meta name="theme-color" content="${themeColor}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="${darkThemeColor}" media="(prefers-color-scheme: dark)">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png"><style>${CSS}</style></head>
<body><header class="masthead"><div class="wrap"><a class="brand" href="/"><img src="/icon.svg" alt="" width="30" height="30">Kadrum</a>
<nav class="nav" aria-label="Main"><a href="/#games">Games</a><a href="/#make">Make one</a></nav></div></header>
<main class="wrap${detail ? ' detail' : ''}">${body}</main><script type="module" src="/assets/client.js"></script></body></html>`;

const health = (c: Creation) => {
  const r = c.releases.at(-1);
  if (c.kind === 'build' && r) return r.check.ok ? '<span class="chip health ok">Check passed</span>' : `<span class="chip health bad">${esc(r.check.errors)} check ${r.check.errors === 1 ? 'error' : 'errors'}</span>`;
  if (c.health) return c.health.ok ? '<span class="chip health ok">Reachable</span>' : `<span class="chip health bad">Unreachable (${esc(c.health.status ?? 'no response')})</span>`;
  return '<span class="chip health mute">Not checked</span>';
};

const tiles = [
  ['#7252d6', '#f4eaff'], ['#4b59b5', '#e7edff'], ['#174e77', '#d2f3ff'], ['#834c95', '#ffe8fa'],
] as const;

function artwork(c: Creation, icon: string | undefined, variant: 'card' | 'stage') {
  let hash = 2166136261;
  for (let i = 0; i < c.id.length; i++) hash = Math.imul(hash ^ c.id.charCodeAt(i), 16777619);
  const [tile, ink] = tiles[(hash >>> 0) % tiles.length]!;
  let pixels = 'M2 2h3v3H2z';
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 4; x++) {
      if (!(hash >>> (y * 4 + x) & 1)) continue;
      pixels += `M${x} ${y}h1v1h-1z`;
      if (x !== 3) pixels += `M${6 - x} ${y}h1v1h-1z`;
    }
  }
  return `<span class="art ${variant}-art" style="--tile:${tile};--tile-ink:${ink}" aria-hidden="true">${
    icon ? `<img src="${esc(icon)}" alt="" data-game-icon>` : ''
  }<svg viewBox="0 0 7 7"><path d="${pixels}"/></svg></span>`;
}

const heroArt = `<svg class="hero-art" viewBox="0 0 336 210" aria-hidden="true">
<defs><pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#c7afff" opacity=".32"/></pattern></defs>
<rect width="336" height="210" rx="18" fill="#251646"/><rect x="1" y="1" width="334" height="208" rx="17" fill="url(#dots)" stroke="#6347a2"/>
<path d="M37 68V38h30m202 0h30v30M37 142v30h30m202 0h30v-30" fill="none" stroke="#997bdc" stroke-width="2"/>
<path d="M76 105h38m108 0h38M168 43v124" fill="none" stroke="#997bdc" stroke-dasharray="3 5"/>
<path d="M146 66v13h13v13h13v13h13v13h-13v13h-13v13h-13v-13h-13V79h13z" fill="#100a20" transform="translate(7 7)"/>
<path d="M146 66v13h13v13h13v13h13v13h-13v13h-13v13h-13v-13h-13V79h13z" fill="#c7afff"/>
<path d="M242 58h8v8h8v8h-8v8h-8v-8h-8v-8h8zM88 136h6v6h6v6h-6v6h-6v-6h-6v-6h6z" fill="#c7afff"/>
</svg>`;

export function listPage(creations: { creation: Creation; icon: string | undefined }[]): string {
  const cards = creations.map(({ creation: c, icon }) => `<a class="card" href="/c/${esc(encodeURIComponent(c.id))}" data-creation="${esc(c.id)}">
${artwork(c, icon, 'card')}<div class="card-info"><div><h3>${esc(c.name)}</h3><p class="byline">By ${esc(c.creator)}</p></div>
<p class="controls"><span class="mute">Controls:</span> ${c.input.length ? esc(c.input.join(', ')) : 'Not specified'}</p>
<div class="chips">${health(c)}${c.multiplayer ? '<span class="chip">Multiplayer</span>' : ''}${c.remixOf ? '<span class="chip">Remix</span>' : ''}${c.remixAllowed ? '<span class="chip">Remixable</span>' : ''}</div>
</div></a>`).join('');
  return layout('Kadrum', `<section class="hero"><div><p class="kicker">Open game directory</p>
<h1>Play browser games.<span>Make your own.</span></h1>
<p class="mute">Kadrum is a directory and toolkit for games that run unchanged on their own, in other sites, or as apps.</p></div>${heroArt}</section>
<section class="section" id="games" aria-labelledby="games-title"><h2 id="games-title">Games</h2>${cards ? `<div class="grid">${cards}</div>` : '<p class="mute">No games have been published yet.</p>'}</section>
<section class="make" id="make" aria-labelledby="make-title"><div><p class="kicker">For developers</p><h2 id="make-title">Make one</h2>
<p>One folder that plays here, inside other sites, and installed offline. Coding agents get the guide from <code>kadrum skill</code>.</p></div>
<ol class="commands"><li><code>kadrum new my-game</code></li><li><code>kadrum check my-game <span>--profile kadrum,pwa --run --play</span></code></li><li><code>kadrum publish my-game <span>--directory &lt;url&gt;</span></code></li></ol></section>`);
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
      return `<tr><td>${STAGE_LABEL[s]}</td><td class="n">${v === null ? '<span class="mute">unknown</span>' : esc(v)}</td></tr>`;
    })
    .join('');
  const segments = (groups: Record<string, { n: number }>) =>
    Object.entries(groups).map(([g, f]) => `${esc(g)} (n=${esc(f.n)})`).join(', ') || 'none';
  const lti = m.launchToInteractive;
  return `<table><thead><tr><th scope="col">Stage</th><th scope="col" class="n">Visits (n=${esc(m.overall.n)})</th></tr></thead><tbody>${rows}</tbody></table>
<p class="segments mute">Launch to interactive: ${lti.n ? `p50 ${esc(lti.p50)} ms, p95 ${esc(lti.p95)} ms (n=${esc(lti.n)})` : 'no samples'}<br>
Devices: ${segments(m.device)}<br>Sources: ${segments(m.source)}<br>Builds: ${segments(m.build)}</p>`;
}

const playIcon = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11L13 8z"/></svg>';
const fullscreenIcon = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4"/></svg>';

export function creationPage(c: Creation, m: Metrics, gameOrigin: string, remixes: Creation[], sessions: unknown[] | null, icon?: string): string {
  const latest = c.releases.at(-1);
  const play =
    c.kind === 'build' && latest
      ? `<div class="player" data-player><div class="stage" data-play="${esc(`${gameOrigin}/${encodeURIComponent(c.id)}/${c.entry}`)}" data-id="${esc(c.id)}" data-build="${esc(latest.digest)}">
<div class="stage-cover">${artwork(c, icon, 'stage')}<button class="button primary" type="button" data-launch>${playIcon} Play</button></div></div>
<div class="player-bar"><span class="mute" role="status">Game stage</span><span class="player-actions"><a class="button" href="${esc(`${gameOrigin}/${encodeURIComponent(c.id)}/`)}" target="_blank" rel="noopener" title="Opens the game on its own page, where the browser offers to install it">Open as app</a> <button class="button" type="button" data-fullscreen disabled>${fullscreenIcon}<span>Fullscreen</span></button></span></div></div>`
      : `<div class="outbound"><a class="button primary" href="${esc(c.url)}" rel="noopener" target="_blank" data-outbound="${esc(c.id)}">${playIcon} Play on ${esc(new URL(c.url!).hostname)}</a></div>`;
  const releases = c.releases.slice().reverse().map((r) =>
    `<tr><td>${esc(r.version)}</td><td><code title="${esc(r.digest)}">${esc(r.digest.replace(/^sha256:/, '').slice(0, 8))}</code></td><td>${esc(r.at.slice(0, 10))}</td><td>${r.check.ok ? 'Pass' : `${esc(r.check.errors)} ${r.check.errors === 1 ? 'error' : 'errors'}`}</td></tr>`).join('');
  const source = c.source && /^https?:\/\//i.test(c.source) ? `<a href="${esc(c.source)}">View source</a>${c.license ? ` (${esc(c.license)})` : ''}` : 'Not published';
  const facts = [
    `<dt>Creator</dt><dd>${esc(c.creator)}</dd>`,
    c.owner ? `<dt>Address</dt><dd><a href="/api/names/@${esc(c.owner)}/${esc(c.id)}" title="Signed release history"><code>@${esc(c.owner.slice(0, 8))}…/${esc(c.id)}</code></a></dd>` : '',
    `<dt>Controls</dt><dd>${c.input.length ? esc(c.input.join(', ')) : 'Not specified'}</dd>`,
    `<dt>Check</dt><dd>${health(c)}</dd>`,
    `<dt>Source</dt><dd>${source}</dd>`,
    c.remixOf ? `<dt>Remix of</dt><dd><a href="${esc(/^https?:\/\//i.test(c.remixOf) ? c.remixOf : `/c/${encodeURIComponent(c.remixOf)}`)}">${esc(c.remixOf)}</a></dd>` : '',
    c.remixAllowed ? '<dt>Remixing</dt><dd>Allowed</dd>' : '',
    remixes.length ? `<dt>Remixed by</dt><dd>${remixes.map((r) => `<a href="/c/${esc(encodeURIComponent(r.id))}">${esc(r.name)}</a>`).join(', ')}</dd>` : '',
    sessions === null ? '' : `<dt>Live sessions</dt><dd>${sessions.length ? `${esc(sessions.length)} open` : 'None right now'}</dd>`,
  ].join('');
  return layout(c.name, `<a class="back" href="/#games">← All games</a><h1>${esc(c.name)}</h1>${play}
<div class="details"><section class="info"><h2>Game details</h2><dl class="facts">${facts}</dl></section>
${releases ? `<section class="info releases"><h2>Releases</h2><table><thead><tr><th scope="col">Version</th><th scope="col">Build</th><th scope="col">Date</th><th scope="col">Check</th></tr></thead><tbody>${releases}</tbody></table></section>` : ''}
<section class="info audience"><h2>Audience funnel</h2>${funnelTable(m)}</section></div>`, true);
}
