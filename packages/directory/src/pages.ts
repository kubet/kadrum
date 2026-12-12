import { CATEGORIES, type Category } from '@kadrum/cli';
import type { Metrics } from './metrics.js';
import { themeColor } from './pwa.js';
import type { Creation, Stage } from './store.js';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeChar = (c: string) => entities[c]!;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, escapeChar);

export interface Card {
  creation: Creation;
  /** The game's own icon on the game origin, if its build has one. */
  icon: string | undefined;
}

/** Games in the "New" grid on the home page; the rest are one click away in All games. */
const NEW_LIMIT = 12;
/** Cards per category row on the home page. */
const ROW_LIMIT = 8;

const CATEGORY_LABEL: Record<Category, string> = {
  action: 'Action', arcade: 'Arcade', puzzle: 'Puzzle', racing: 'Racing', sports: 'Sports', shooter: 'Shooter',
  platformer: 'Platformer', strategy: 'Strategy', simulation: 'Simulation', adventure: 'Adventure', rpg: 'RPG',
  card: 'Card', word: 'Word', music: 'Music', casual: 'Casual',
};

export const isCategory = (v: unknown): v is Category => (CATEGORIES as readonly unknown[]).includes(v);
/** Stored categories that are on the fixed list. */
const categoriesOf = (c: Creation) => (c.categories ?? []).filter(isCategory);
const gameHref = (c: Creation) => `/c/${encodeURIComponent(c.id)}`;
const categoryHref = (k: Category) => `/category/${k}`;
const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Listing cards need only the cover, not the entire gallery. */
function coverUrl(c: Creation, gameOrigin: string) {
  const release = c.kind === 'build' ? c.releases.at(-1) : undefined;
  const first = release?.screenshots?.[0];
  if (release && first) return `${gameOrigin}/${release.digest.replace(':', '-')}/${encodePath(first)}`;
}

interface Shelf {
  category: Category;
  count: number;
  cards: Card[];
}

/** Count all games in one pass, keeping only the cards this page will display. */
function shelves(cards: Card[], page: 'home' | 'all' | Category) {
  const groups = new Map<string, Shelf>();
  for (const category of CATEGORIES) groups.set(category, { category, count: 0, cards: [] });
  for (const card of cards) {
    if (!card.creation.categories) continue;
    for (const key of card.creation.categories) {
      const group = groups.get(key);
      if (!group) continue;
      group.count++;
      if (page === key || (page === 'home' && group.count <= ROW_LIMIT)) group.cards.push(card);
    }
  }
  // Stable sort breaks ties in manifest category order.
  return [...groups.values()].filter((g) => g.count).sort((a, b) => b.count - a.count);
}

const dateFormat = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const date = (iso: string) => `<time datetime="${esc(iso.slice(0, 10))}">${dateFormat.format(new Date(iso))}</time>`;

export const CSS = `
:root{color-scheme:dark;--bg:${themeColor};--raise:#14111c;--card:#18151f;--card-2:#211d2b;--line:#2a2535;--line-2:#3d3550;--fg:#f5f2fb;--soft:#d9d2e8;--mute:#a9a2b9;--accent:#c4adff;--play:#7650f0;--play-hover:#6743e2;--ok:#86dcb7;--bad:#ff9fab;--r:14px}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:radial-gradient(1100px 480px at 78% -140px,#2b1c57,transparent 70%) no-repeat,var(--bg);color:var(--fg);font:16px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:.2em}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
h1,h2,h3,p,dl,dd,figure{margin:0}
h1,h2,h3{line-height:1.08;letter-spacing:-.025em;font-weight:800}
ul,ol{margin:0;padding:0;list-style:none}
img{max-width:100%}
button{font:inherit;cursor:pointer}
button:disabled{cursor:default}
code{font:.85em/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip{position:absolute;left:12px;top:-60px;z-index:20;padding:10px 14px;border-radius:8px;background:var(--fg);color:var(--bg);font-weight:700}
.skip:focus{top:10px}
.wrap{width:min(100% - 32px,1200px);margin-inline:auto}
main{flex:1;padding-bottom:56px}
.mute{color:var(--mute)}
.eyebrow{color:var(--accent);font:700 .75rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase}
.masthead{position:sticky;top:0;z-index:10;background:#0d0b13e6;border-bottom:1px solid var(--line);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.masthead .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:60px}
.brand{display:flex;align-items:center;gap:10px;font-size:1.2rem;font-weight:800;letter-spacing:-.04em;text-decoration:none}
.brand img{width:30px;height:30px;border-radius:8px}
.nav{display:flex;gap:clamp(14px,4vw,28px);font-size:.9375rem;font-weight:600}
.nav a{text-decoration:none;color:var(--soft)}
.nav a:hover{color:var(--fg);text-decoration:underline}
.button{display:inline-flex;gap:8px;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border:1px solid var(--line-2);border-radius:10px;background:transparent;color:var(--fg);font-weight:700;font-size:.9375rem;text-decoration:none;white-space:nowrap;transition:background-color .15s,border-color .15s}
.button:hover{background:var(--card-2);border-color:#544a6c}
.button:disabled{color:var(--mute);background:transparent;border-color:var(--line)}
.button svg{width:16px;height:16px;flex:none}
.primary{background:var(--play);border-color:var(--play);color:#fff;box-shadow:0 8px 24px -10px #7650f0}
.primary:hover{background:var(--play-hover);border-color:var(--play-hover)}
.big{min-height:52px;padding:0 30px;font-size:1.0625rem;border-radius:12px}
.big svg{width:18px;height:18px}
.actions{display:flex;flex-wrap:wrap;gap:10px}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tag{display:inline-block;padding:3px 10px;border-radius:999px;background:#251f33;color:#ddd3f7;font-size:.75rem;font-weight:650;text-decoration:none;line-height:1.5}
.tag:hover{background:#33294a;color:#fff}
.byline{color:var(--mute);font-size:.9375rem}
.byline strong{color:var(--soft);font-weight:650}
.chip{display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:.75rem;font-weight:650;background:var(--card-2);color:var(--soft)}
.chip.ok{color:var(--ok)}
.chip.bad{color:var(--bad)}
.health::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}
.art{position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(circle,#ffffff26 1px,transparent 1.5px) center/16px 16px,radial-gradient(circle at 30% 20%,#ffffff1f,transparent 60%),var(--tile)}
.art svg{width:clamp(40px,22%,96px);height:auto;aspect-ratio:1;fill:var(--ink);filter:drop-shadow(5px 5px 0 #0000004d)}
.art img{position:absolute;width:clamp(40px,22%,96px);aspect-ratio:1;object-fit:contain}
.art img:not([hidden])+svg{visibility:hidden}
.cover{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;background:#07060b}
.cover>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:transform .35s ease}
.intro{padding-block:44px 8px}
.intro h1{font-size:clamp(2.3rem,7vw,4.4rem);margin-block:10px 14px;letter-spacing:-.04em}
.intro h1 span{display:block;color:var(--accent)}
.intro p:last-child{max-width:52ch;color:var(--soft);font-size:clamp(1rem,2vw,1.125rem)}
.feature{position:relative;display:grid;margin-top:24px;border:1px solid var(--line);border-radius:20px;overflow:hidden;background:#17131f}
.feature-media{position:relative;display:block;aspect-ratio:16/9;background:#07060b}
.feature-media>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.feature-media::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,transparent 62%,#17131f)}
.feature-body{display:flex;flex-direction:column;gap:12px;padding:20px 20px 24px;background:radial-gradient(420px 280px at 100% 0,#2b1f50,transparent 70%)}
.feature-title{font-size:clamp(2rem,4.6vw,3.1rem);letter-spacing:-.035em}
.feature-title a{text-decoration:none}
.feature-title a:hover{text-decoration:underline;text-decoration-thickness:2px}
.feature-desc{color:var(--soft);font-size:1.0625rem;max-width:44ch}
.feature .actions{margin-top:8px}
.catbar{margin-top:28px}
.catbar ul{display:flex;gap:8px;overflow-x:auto;padding:3px 3px 10px;scrollbar-width:none}
.catbar ul::-webkit-scrollbar{display:none}
.catbar a{position:relative;display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 15px;border:1px solid var(--line);border-radius:999px;background:var(--card);font-size:.9375rem;font-weight:650;text-decoration:none;white-space:nowrap}
.catbar a:hover{background:var(--card-2);border-color:var(--line-2)}
.catbar a[aria-current]{background:var(--fg);border-color:var(--fg);color:#120f19}
.count{color:var(--mute);font-size:.8125rem;font-variant-numeric:tabular-nums}
.catbar a[aria-current] .count{color:#4d4560}
.section{margin-top:34px}
.section-head{display:flex;align-items:baseline;justify-content:space-between;gap:16px;margin-bottom:14px}
.section-head h2{font-size:1.375rem;letter-spacing:-.02em}
.section-head h2 a{display:inline-flex;align-items:center;gap:6px;text-decoration:none}
.section-head h2 a svg{width:18px;height:18px;color:var(--mute);transition:transform .15s}
.section-head h2 a:hover svg{transform:translateX(3px);color:var(--fg)}
.more{color:var(--accent);font-size:.875rem;font-weight:650;text-decoration:none;white-space:nowrap}
.more:hover{text-decoration:underline}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,158px),1fr))}
.shelf{display:grid;grid-auto-flow:column;grid-auto-columns:min(78%,290px);gap:12px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;padding:4px 2px 12px;margin:-4px -2px 0;scrollbar-width:thin;scrollbar-color:var(--line-2) transparent}
.shelf>li{scroll-snap-align:start}
.card{position:relative;display:flex;flex-direction:column;height:100%;border:1px solid var(--line);border-radius:var(--r);overflow:hidden;background:var(--card);transition:transform .18s ease,border-color .18s,box-shadow .18s}
.card:hover,.card:focus-within{transform:translateY(-3px);border-color:#4b4066;box-shadow:0 18px 34px -18px #000}
.card:hover .cover>img{transform:scale(1.045)}
.card-body{display:flex;flex-direction:column;gap:5px;flex:1;padding:11px 13px 13px}
.card-title{font-size:1rem;font-weight:750;letter-spacing:-.01em;line-height:1.25}
.card-title a{text-decoration:none}
.card-title a::after{content:'';position:absolute;inset:0;z-index:1}
.card-title a:focus-visible{outline:none}
.card:has(.card-title a:focus-visible){outline:3px solid var(--accent);outline-offset:3px}
.card-by{color:var(--mute);font-size:.8125rem}
.card-desc{display:none;color:var(--soft);font-size:.875rem;line-height:1.45;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.card .tags{position:relative;z-index:2;margin-top:auto;padding-top:6px}
.card .warn{color:var(--bad);font-size:.8125rem;font-weight:650}
.empty-note{padding:28px;border:1px dashed var(--line-2);border-radius:var(--r);color:var(--mute);text-align:center}
.page-head{padding-block:28px 0}
.page-head h1{font-size:clamp(2.1rem,6vw,3.4rem);margin-block:6px 6px;letter-spacing:-.035em}
.crumbs{margin-top:22px;font-size:.875rem;color:var(--mute)}
.crumbs ol{display:flex;flex-wrap:wrap;gap:6px}
.crumbs li+li::before{content:'/';margin-right:6px;color:var(--line-2)}
.crumbs a{color:var(--soft);text-decoration:none}
.crumbs a:hover{color:var(--fg);text-decoration:underline}
.make{display:grid;gap:18px;margin-top:52px;padding:24px;border:1px solid var(--line);border-radius:20px;background:linear-gradient(135deg,#1d1534,#15121c 70%)}
.make h2{font-size:clamp(1.6rem,4vw,2.2rem);margin-block:6px 10px}
.make p{color:var(--soft)}
.commands{display:grid;gap:8px;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:#0d0b13}
.commands code{color:#e9e2ff}
.commands span{white-space:nowrap}
.footer{border-top:1px solid var(--line);padding-block:22px 30px;color:var(--mute);font-size:.875rem}
.footer .wrap{display:flex;flex-wrap:wrap;gap:8px 20px;justify-content:space-between}
.footer nav{display:flex;gap:18px}
.footer a{color:var(--soft)}
.game{display:grid;gap:22px;margin-top:10px}
.game-head{display:grid;gap:10px}
.game-head h1{font-size:clamp(2.2rem,6vw,3.6rem);letter-spacing:-.04em}
.game-desc{color:var(--soft);font-size:clamp(1.0625rem,2vw,1.1875rem);max-width:62ch}
.game-main{display:grid;gap:14px;min-width:0}
.player{border:1px solid var(--line);border-radius:16px;overflow:hidden;background:var(--card)}
.stage{position:relative;aspect-ratio:16/9;display:grid;place-items:center;background:#07060b}
.stage iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.stage iframe:focus-visible{outline-offset:-4px}
.stage-cover{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:18px;background:radial-gradient(circle,#3b2a6e,#1b1430 60%,#0f0c17)}
.stage-cover::before{content:'';position:absolute;inset:0;background:radial-gradient(circle,#ffffff22 1px,transparent 1.5px) center/18px 18px;mask-image:radial-gradient(ellipse,#000,transparent 78%);pointer-events:none}
.stage-cover>*{position:relative}
.stage-shot{position:absolute!important;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.42) saturate(1.15)}
.stage-tile{position:relative;width:clamp(64px,11vw,112px);aspect-ratio:1;border-radius:18px;overflow:hidden;box-shadow:0 16px 40px -16px #000}
.player-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;font-size:.875rem;border-top:1px solid var(--line)}
.player-actions{display:flex;gap:8px;margin-left:auto}
.player-bar [role=status]{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.player:fullscreen{display:flex;flex-direction:column;border:0;border-radius:0}
.player:fullscreen .stage{flex:1;aspect-ratio:auto}
.gallery{display:grid;gap:10px;grid-template-columns:repeat(3,minmax(0,1fr))}
.gallery a{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;border:1px solid var(--line);border-radius:10px;background:#07060b}
.gallery img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:transform .25s ease}
.gallery a:hover img{transform:scale(1.05)}
.gallery a:hover{border-color:var(--line-2)}
.lightbox{width:min(1240px,94vw);max-width:none;max-height:none;padding:0;border:0;background:transparent;color:var(--fg)}
.lightbox::backdrop{background:#06050bdd;backdrop-filter:blur(6px)}
.lightbox figure{display:grid;gap:12px}
.lightbox img{display:block;width:100%;height:auto;max-height:78vh;object-fit:contain;border-radius:12px;background:#000}
.lightbox-bar{display:flex;align-items:center;justify-content:space-between;gap:10px}
.lightbox-bar form{margin:0}
.lightbox-nav{display:flex;align-items:center;gap:10px}
.panel{padding:18px;border:1px solid var(--line);border-radius:16px;background:var(--card)}
.panel h2,.block h2{font-size:1.125rem;letter-spacing:-.015em;margin-bottom:12px}
.facts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:10px 16px;align-items:baseline;font-size:.9375rem}
.facts dt{color:var(--mute);font-size:.8125rem;font-weight:600}
.facts a{color:var(--accent)}
.facts .tags a{color:#ddd3f7}
.block{min-width:0}
.outbound{display:grid;place-items:center;gap:14px}
table{width:100%;border-collapse:collapse;font-size:.875rem}
th,td{padding:9px 8px;text-align:left;border-bottom:1px solid var(--line)}
th{color:var(--mute);font-weight:600;font-size:.8125rem}
th:first-child,td:first-child{padding-left:0}
td a{color:var(--accent)}
.n{text-align:right;font-variant-numeric:tabular-nums}
.segments{margin-top:12px;font-size:.875rem}
.missing{padding-block:72px;display:grid;gap:14px;justify-items:start}
.missing h1{font-size:clamp(2.4rem,7vw,4rem)}
@media(min-width:600px){
  .grid{gap:16px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}
  .card-desc{display:-webkit-box}
  .gallery{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
  .player-bar [role=status]{position:static;width:auto;height:auto;clip-path:none}
  .card-title{font-size:1.0625rem}
}
@media(min-width:900px){
  .feature{grid-template-columns:minmax(0,1.75fr) minmax(320px,1fr)}
  .feature-media::after{background:linear-gradient(90deg,transparent 70%,#17131f)}
  .feature-body{justify-content:center;padding:36px 34px}
  .shelf{grid-auto-columns:calc((100% - 48px)/4);gap:16px}
  .make{grid-template-columns:1fr 1.15fr;align-items:center;padding:32px}
  .game{grid-template-columns:minmax(0,1fr) 330px;grid-template-rows:auto auto auto auto 1fr;grid-template-areas:"head head" "main side" "rel side" "aud side" ". side";column-gap:28px}
  .game-head{grid-area:head}.game-main{grid-area:main}.game-side{grid-area:side}.game-releases{grid-area:rel}.game-audience{grid-area:aud}
  .game-side{align-self:start;position:sticky;top:84px}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}.card:hover,.card:focus-within{transform:none}}`;

const chevron = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 3 5 5-5 5"/></svg>';
const playIcon = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11L13 8z"/></svg>';
const fullscreenIcon = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4"/></svg>';

interface Meta {
  description?: string | undefined;
  image?: string | undefined;
  player?: boolean;
}

const layout = (title: string, body: string, meta: Meta = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
${meta.description ? `<meta name="description" content="${esc(meta.description)}">` : ''}<meta property="og:title" content="${esc(title)}">${meta.image ? `<meta property="og:image" content="${esc(meta.image)}">` : ''}
<meta name="theme-color" content="${themeColor}"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png"><link rel="stylesheet" href="/assets/style.css"></head>
<body><a class="skip" href="#main">Skip to content</a>
<header class="masthead"><div class="wrap"><a class="brand" href="/"><img src="/icon.svg" alt="" width="30" height="30">Kadrum</a>
<nav class="nav" aria-label="Main"><a href="/#categories">Categories</a><a href="/#make">Make a game</a></nav></div></header>
<main id="main" class="wrap">${body}</main>
<footer class="footer"><div class="wrap"><span>Kadrum, an open directory of browser games</span><nav aria-label="Footer"><a href="/games">All games</a><a href="/#make">Make a game</a><a href="/api/creations">API</a></nav></div></footer>
<script type="module" src="/assets/client.js"></script>${meta.player ? '<script type="module" src="/assets/game.js"></script>' : ''}</body></html>`;

const health = (c: Creation) => {
  const r = c.releases.at(-1);
  if (c.kind === 'build' && r) return r.check.ok ? '<span class="chip health ok">Check passed</span>' : `<span class="chip health bad">${esc(plural(r.check.errors, 'check error', 'check errors'))}</span>`;
  if (c.health) return c.health.ok ? '<span class="chip health ok">Reachable</span>' : `<span class="chip health bad">Unreachable (${esc(c.health.status ?? 'no response')})</span>`;
  return '<span class="chip health">Not checked</span>';
};

/** Only problems show on cards. */
const warning = (c: Creation) => {
  const r = c.releases.at(-1);
  if (c.kind === 'build' && r && !r.check.ok) return `<p class="warn">${esc(plural(r.check.errors, 'check error', 'check errors'))}</p>`;
  if (c.kind === 'url' && c.health && !c.health.ok) return '<p class="warn">Unreachable</p>';
  return '';
};

const tiles = [
  ['#5b3fc4', '#efe6ff'], ['#2f4bb0', '#e2eaff'], ['#155a7e', '#d2f3ff'], ['#7b3f8f', '#ffe3f8'], ['#2c6a55', '#dcfbec'],
] as const;

/** Generated art from the id; the game's own icon on top when its build has one. */
function art(c: Creation, icon: string | undefined) {
  let hash = 2166136261;
  for (let i = 0; i < c.id.length; i++) hash = Math.imul(hash ^ c.id.charCodeAt(i), 16777619);
  const [tile, ink] = tiles[(hash >>> 0) % tiles.length]!;
  let pixels = 'M2 2h3v3H2z';
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 4; x++) {
      if (!((hash >>> (y * 4 + x)) & 1)) continue;
      pixels += `M${x} ${y}h1v1h-1z`;
      if (x !== 3) pixels += `M${6 - x} ${y}h1v1h-1z`;
    }
  }
  return `<span class="art" style="--tile:${tile};--ink:${ink}" aria-hidden="true">${
    icon ? `<img src="${esc(icon)}" alt="" loading="lazy" data-game-icon>` : ''
  }<svg viewBox="0 0 7 7"><path d="${pixels}"/></svg></span>`;
}

/** 16:9 box: the first screenshot over generated art (shown if the image fails), or the art alone. */
const cover = (c: Creation, icon: string | undefined, shot: string | undefined) =>
  `<span class="cover">${art(c, shot ? undefined : icon)}${shot ? `<img src="${esc(shot)}" alt="" width="640" height="360" loading="lazy" decoding="async" data-cover>` : ''}</span>`;

const categoryTags = new Map(CATEGORIES.map((k) => [k, `<li><a class="tag" href="${categoryHref(k)}">${esc(CATEGORY_LABEL[k])}</a></li>`]));
const tags = (list: Category[]) =>
  list.length ? `<ul class="tags" aria-label="Categories">${list.map((k) => categoryTags.get(k)).join('')}</ul>` : '';

function card({ creation: c, icon }: Card, gameOrigin: string) {
  return `<li><article class="card" data-creation="${esc(c.id)}">${cover(c, icon, coverUrl(c, gameOrigin))}
<div class="card-body"><h3 class="card-title"><a href="${esc(gameHref(c))}">${esc(c.name)}</a></h3><p class="card-by">By ${esc(c.creator)}</p>
${c.description ? `<p class="card-desc">${esc(c.description)}</p>` : ''}${warning(c)}${tags(categoriesOf(c))}</div></article></li>`;
}

const grid = (cards: Card[], render: (c: Card) => string) => `<ul class="grid">${cards.map(render).join('')}</ul>`;

function categoryBar(groups: Shelf[], total: number, current?: Category | 'all') {
  if (!total) return '';
  const item = (href: string, label: string, n: number, on: boolean) =>
    `<li><a href="${esc(href)}"${on ? ' aria-current="page"' : ''}>${esc(label)}<span class="count">${esc(n)}<span class="sr"> ${n === 1 ? 'game' : 'games'}</span></span></a></li>`;
  return `<nav class="catbar" id="categories" aria-label="Categories"><ul>${item('/games', 'All games', total, current === 'all')}${groups
    .map(({ category: k, count }) => item(categoryHref(k), CATEGORY_LABEL[k], count, current === k))
    .join('')}</ul></nav>`;
}

function feature({ creation: c }: Card, shot: string, gameOrigin: string) {
  const href = gameHref(c);
  return `<section class="feature" data-creation="${esc(c.id)}" aria-labelledby="feature-title">
<a class="feature-media" href="${esc(href)}" tabindex="-1" aria-hidden="true">${art(c, undefined)}<img src="${esc(shot)}" alt="" width="1280" height="720" fetchpriority="high" decoding="async" data-cover></a>
<div class="feature-body"><p class="eyebrow">Featured</p><h2 class="feature-title" id="feature-title"><a href="${esc(href)}">${esc(c.name)}</a></h2>
<p class="byline">By <strong>${esc(c.creator)}</strong></p>${c.description ? `<p class="feature-desc">${esc(c.description)}</p>` : ''}${tags(categoriesOf(c))}
<div class="actions"><a class="button primary big" href="${esc(href)}#play">${playIcon} Play</a>${
    c.kind === 'build' ? `<a class="button big" href="${esc(`${gameOrigin}/${encodeURIComponent(c.id)}/`)}" target="_blank" rel="noopener" title="Opens the game on its own page, where the browser offers to install it">Open as app</a>` : ''
  }</div></div></section>`;
}

const make = `<section class="make" id="make" aria-labelledby="make-title"><div><p class="eyebrow">For developers</p><h2 id="make-title">Make a game</h2>
<p>One folder of static files that plays here, inside other sites, and installed offline. Coding agents get the guide from <code>kadrum skill</code>.</p></div>
<ol class="commands"><li><code>kadrum new my-game</code></li><li><code>kadrum check my-game <span>--profile kadrum,pwa --run --play</span></code></li><li><code>kadrum shots my-game</code></li><li><code>kadrum publish my-game <span>--directory &lt;url&gt;</span></code></li></ol></section>`;

/** `cards` newest first. */
export function homePage(cards: Card[], gameOrigin: string): string {
  const groups = shelves(cards, 'home');
  // A game can appear in New and on several shelves. Reuse its markup within this response.
  const rendered = new Map<Card, string>();
  const render = (x: Card) => {
    let html = rendered.get(x);
    if (!html) {
      html = card(x, gameOrigin);
      rendered.set(x, html);
    }
    return html;
  };
  let head = `<section class="intro"><p class="eyebrow">Open game directory</p><h1>Play browser games.<span>Make your own.</span></h1>
<p>Kadrum is a directory and toolkit for games that run unchanged on their own, in other sites, or as apps.</p></section>`;
  for (const x of cards) {
    const shot = coverUrl(x.creation, gameOrigin);
    if (!shot) continue;
    head = `<h1 class="sr">Kadrum: browser games</h1>${feature(x, shot, gameOrigin)}`;
    break;
  }
  const fresh = cards.length
    ? `<section class="section" aria-labelledby="new-title"><div class="section-head"><h2 id="new-title">New</h2>${
        cards.length > NEW_LIMIT ? `<a class="more" href="/games">All ${esc(cards.length)} games</a>` : ''
      }</div>${grid(cards.slice(0, NEW_LIMIT), render)}</section>`
    : '<p class="empty-note section">No games have been published yet.</p>';
  const rows = groups
    .map(({ category: k, count: n, cards: list }) => {
      return `<section class="section" aria-labelledby="row-${esc(k)}"><div class="section-head"><h2 id="row-${esc(k)}"><a href="${esc(categoryHref(k))}">${esc(CATEGORY_LABEL[k])}${chevron}</a></h2>${
        n > list.length ? `<a class="more" href="${esc(categoryHref(k))}">See all ${esc(n)}</a>` : ''
      }</div><ul class="shelf">${list.map(render).join('')}</ul></section>`;
    })
    .join('');
  return layout('Kadrum: browser games', head + categoryBar(groups, cards.length) + fresh + rows + make, {
    description: 'Browser games that run on their own, inside other sites, or installed as apps.',
  });
}

/** All games, or one category's. `all` is every card, newest first, for the category bar. */
export function listingPage(all: Card[], gameOrigin: string, category?: Category): string {
  const groups = shelves(all, category ?? 'all');
  const cards = category ? groups.find((g) => g.category === category)?.cards ?? [] : all;
  const title = category ? CATEGORY_LABEL[category] : 'All games';
  return layout(`${category ? `${title} games` : title} · Kadrum`, `<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="/">Store</a></li></ol></nav>
<header class="page-head">${category ? '<p class="eyebrow">Category</p>' : ''}<h1>${esc(title)}</h1><p class="mute">${esc(plural(cards.length, 'game', 'games'))}</p></header>
${categoryBar(groups, all.length, category ?? 'all')}
<div class="section">${cards.length ? grid(cards, (x) => card(x, gameOrigin)) : `<p class="empty-note">No ${esc(title.toLowerCase())} games yet.</p>`}</div>`);
}

export function notFoundPage(message: string): string {
  return layout('Not found · Kadrum', `<section class="missing"><p class="eyebrow">404</p><h1>Not found</h1><p class="mute">${esc(message)}</p>
<a class="button primary" href="/">Back to the store</a></section>`);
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

function gallery(c: Creation, shots: string[]) {
  if (!shots.length) return '';
  const nav = shots.length > 1
    ? '<div class="lightbox-nav"><button class="button" type="button" data-prev>Previous</button><span data-shot-count aria-live="polite"></span><button class="button" type="button" data-next>Next</button></div>'
    : '<span></span>';
  return `<section class="block" aria-labelledby="shots-title"><h2 class="sr" id="shots-title">Screenshots</h2><ul class="gallery">${shots
    .map((url, i) => {
      const u = esc(url);
      return `<li><a href="${u}" target="_blank" rel="noopener" data-shot><img src="${u}" alt="${esc(`${c.name}, screenshot ${i + 1} of ${shots.length}`)}" width="640" height="360" loading="lazy" decoding="async"></a></li>`;
    })
    .join('')}</ul>
<dialog class="lightbox" aria-label="${esc(`${c.name} screenshots`)}" data-lightbox><figure><img alt="" width="1280" height="720" data-lightbox-image>
<figcaption class="lightbox-bar">${nav}<form method="dialog"><button class="button">Close</button></form></figcaption></figure></dialog></section>`;
}

export function creationPage(c: Creation, m: Metrics, gameOrigin: string, remixes: Creation[], sessions: unknown[] | null, icon?: string): string {
  const latest = c.releases.at(-1);
  const latestDate = latest && date(latest.at);
  const base = c.kind === 'build' && latest ? `${gameOrigin}/${latest.digest.replace(':', '-')}/` : undefined;
  const shots = base && latest?.screenshots ? latest.screenshots.map((path) => base + encodePath(path)) : [];
  const cats = categoriesOf(c);
  const categoryTagsHtml = tags(cats);
  const play =
    c.kind === 'build' && latest
      ? `<div class="player" id="play" data-player><div class="stage" data-play="${esc(`${gameOrigin}/${encodeURIComponent(c.id)}/${encodePath(latest.entry ?? c.entry ?? 'index.html')}`)}" data-id="${esc(c.id)}" data-build="${esc(latest.digest)}" data-name="${esc(c.name)}">
<div class="stage-cover">${shots[0] ? `<img class="stage-shot" src="${esc(shots[0])}" alt="" fetchpriority="high" data-cover>` : `<span class="stage-tile">${art(c, icon)}</span>`}<button class="button primary big" type="button" data-launch>${playIcon} Play</button></div></div>
<div class="player-bar"><span class="mute" role="status">Game stage</span><span class="player-actions"><a class="button" href="${esc(`${gameOrigin}/${encodeURIComponent(c.id)}/`)}" target="_blank" rel="noopener" title="Opens the game on its own page, where the browser offers to install it">Open as app</a><button class="button" type="button" data-fullscreen disabled>${fullscreenIcon}<span>Fullscreen</span></button></span></div></div>`
      : `<div class="player"><div class="stage"><div class="stage-cover outbound"><span class="stage-tile">${art(c, undefined)}</span><a class="button primary big" href="${esc(c.url)}" rel="noopener" target="_blank" data-outbound="${esc(c.id)}">${playIcon} Play on ${esc(new URL(c.url!).hostname)}</a></div></div></div>`;
  let releases = '';
  for (let i = c.releases.length - 1; i >= 0; i--) {
    const r = c.releases[i]!;
    const hex = r.digest.replace(/^sha256:/, '');
    const entry = encodePath(r.entry ?? c.entry ?? 'index.html');
    const url = `${gameOrigin}/${r.digest.replace(':', '-')}/${entry}`;
    releases += `<tr><td>${esc(r.version)}${r === latest ? ' <span class="chip">Latest</span>' : ''}</td><td>${r === latest ? latestDate : date(r.at)}</td><td><a href="${esc(url)}" target="_blank" rel="noopener" title="${esc(r.digest)}"><span class="sr">Play build </span><code>${esc(hex.slice(0, 8))}</code></a></td><td>${r.check.ok ? 'Pass' : esc(plural(r.check.errors, 'error', 'errors'))}</td></tr>`;
  }
  const source = c.source && /^https?:\/\//i.test(c.source) ? `<a href="${esc(c.source)}">View source</a>${c.license ? ` (${esc(c.license)})` : ''}` : 'Not published';
  const facts = [
    `<dt>Creator</dt><dd>${esc(c.creator)}</dd>`,
    cats.length ? `<dt>Categories</dt><dd>${categoryTagsHtml}</dd>` : '',
    `<dt>Released</dt><dd>${c.createdAt === latest?.at ? latestDate : date(c.createdAt)}</dd>`,
    latest ? `<dt>Version</dt><dd>${esc(latest.version)}, ${latestDate}</dd>` : '',
    c.owner ? `<dt>Address</dt><dd><a href="/api/names/@${esc(c.owner)}/${esc(c.id)}" title="Signed release history"><code>@${esc(c.owner.slice(0, 8))}…/${esc(c.id)}</code></a></dd>` : '',
    `<dt>Controls</dt><dd>${c.input.length ? esc(c.input.join(', ')) : 'Not specified'}</dd>`,
    `<dt>Check</dt><dd>${health(c)}</dd>`,
    `<dt>Source</dt><dd>${source}</dd>`,
    c.remixOf ? `<dt>Remix of</dt><dd><a href="${esc(/^https?:\/\//i.test(c.remixOf) ? c.remixOf : `/c/${encodeURIComponent(c.remixOf)}`)}">${esc(c.remixOf)}</a></dd>` : '',
    c.remixAllowed ? '<dt>Remixing</dt><dd>Allowed</dd>' : '',
    remixes.length ? `<dt>Remixed by</dt><dd>${remixes.map((r) => `<a href="${esc(gameHref(r))}">${esc(r.name)}</a>`).join(', ')}</dd>` : '',
    sessions === null ? '' : `<dt>Live sessions</dt><dd>${sessions.length ? `${esc(sessions.length)} open` : 'None right now'}</dd>`,
  ].join('');
  const crumbs = `<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="/">Store</a></li>${cats[0] ? `<li><a href="${esc(categoryHref(cats[0]))}">${esc(CATEGORY_LABEL[cats[0]])}</a></li>` : ''}</ol></nav>`;
  return layout(`${c.name} · Kadrum`, `${crumbs}<div class="game">
<header class="game-head"><h1>${esc(c.name)}</h1><p class="byline">By <strong>${esc(c.creator)}</strong></p>${c.description ? `<p class="game-desc">${esc(c.description)}</p>` : ''}${categoryTagsHtml}</header>
<div class="game-main">${play}${gallery(c, shots)}</div>
<aside class="game-side" aria-labelledby="details-title"><section class="panel"><h2 id="details-title">Details</h2><dl class="facts">${facts}</dl></section></aside>
${releases ? `<section class="block game-releases" aria-labelledby="releases-title"><h2 id="releases-title">Releases</h2><table><thead><tr><th scope="col">Version</th><th scope="col">Date</th><th scope="col">Build</th><th scope="col">Check</th></tr></thead><tbody>${releases}</tbody></table></section>` : ''}
<section class="block game-audience" aria-labelledby="audience-title"><h2 id="audience-title">Audience funnel</h2>${funnelTable(m)}</section></div>`, { description: c.description, image: shots[0], player: !!base });
}
