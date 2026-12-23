import { CATEGORIES, type Category } from '@kadrum/cli';
import { githubIcon, glyph, lettering, mark, rock } from './brand.js';
import type { Creation } from './store.js';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => entities[c]!);
const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');
const gameHref = (c: Creation) => `/c/${encodeURIComponent(c.id)}`;
const dateFormat = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const date = (iso: string) => `<time datetime="${esc(iso.slice(0, 10))}">${dateFormat.format(new Date(iso))}</time>`;
const playIcon = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2q0-1 1-.5l10 6q1 .5 0 1l-10 6q-1 .5-1-.5z"/></svg>';

export interface Card {
  creation: Creation;
  icon: string | undefined;
}

const labels: Record<Category, string> = {
  action: 'Action', arcade: 'Arcade', puzzle: 'Puzzle', racing: 'Racing', sports: 'Sports', shooter: 'Shooter',
  platformer: 'Platformer', strategy: 'Strategy', simulation: 'Simulation', adventure: 'Adventure', rpg: 'RPG',
  card: 'Card', word: 'Word', music: 'Music', casual: 'Casual',
};
export const isCategory = (v: unknown): v is Category => (CATEGORIES as readonly unknown[]).includes(v);
const categoriesOf = (c: Creation) => (c.categories ?? []).filter(isCategory);
const navigation = [
  ['store', '/', 'Store'], ['library', '/library', 'Library'], ['categories', '/categories', 'Categories'], ['make', '/make', 'Make a game'],
] as const;
type Destination = typeof navigation[number][0] | 'apk';

function state(message: string, icon = mark) {
  return `<div class="state">${icon}<p>${esc(message)}</p></div>`;
}

interface Page {
  section?: Destination;
  heading?: string;
  description?: string | undefined;
  player?: boolean;
}

function layout(title: string, body: string, options: Page = {}) {
  const nav = navigation.map(([key, href, name]) =>
    `<a href="${href}"${options.section === key ? ' aria-current="page"' : ''}>${glyph(key)}${name}</a>`).join('');
  const description = esc(options.description ?? 'Find and play browser games on Kadrum.');
  const pageTitle = esc(`${title} · Kadrum`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${pageTitle}</title>
<meta name="description" content="${description}"><meta property="og:title" content="${pageTitle}"><meta property="og:description" content="${description}">
<meta property="og:image" content="https://kadrum.dev/preview.jpg"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${rock}"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/spectral.woff2" as="font" type="font/woff2" crossorigin>
<link rel="apple-touch-icon" href="/icon-192.png"><script>if(/KadrumTV|KadrumAndroid|Android TV|GoogleTV|AFT[A-Z0-9]|BRAVIA|SmartTV|SHIELD/i.test(navigator.userAgent)){var c=document.documentElement.classList;c.add('tv-ui');if(/KadrumTV|KadrumAndroid/i.test(navigator.userAgent))c.add('kadrum-app');}</script><link rel="stylesheet" href="/assets/style.css"></head>
<body><a class="skip" href="#main">Skip to content</a>
<div class="wall" aria-hidden="true"><div class="torch"></div></div>
<header><div class="rail"><a class="brand" aria-label="Kadrum" href="/">${mark}${lettering}</a><nav aria-label="Main">${nav}</nav><a class="rail-apk" href="/apk"${options.section === 'apk' ? ' aria-current="page"' : ''}>${glyph('android')}<span>Android TV &amp; Phone</span></a></div>
<div class="header-tools"><div class="search"><label for="query">${glyph('search')}</label><input id="query" type="search" aria-label="Search games" placeholder="Search games" autocomplete="off" aria-keyshortcuts="/"><kbd>/</kbd><button type="button" aria-label="Clear search">${glyph('close')}</button></div>
<a class="icon-link gh-link" href="https://github.com/kubet/kadrum" target="_blank" rel="noopener" title="Kadrum on GitHub" aria-label="Kadrum on GitHub">${githubIcon}</a></div></header>
<main id="main"><div class="heading">${options.heading ?? `<h1>${esc(title)}</h1>`}</div>
<section id="results" hidden><h2>Search results</h2><div role="status">${state('Loading games.')}</div><ul class="grid"></ul></section>
<div id="content">${body}</div></main><script type="module" src="/assets/client.js"></script>${options.player ? '<script type="module" src="/assets/game.js"></script>' : ''}</body></html>`;
}

function screenshot(c: Creation, origin: string) {
  const release = c.releases.at(-1);
  const file = release?.screenshots?.[0];
  if (release && file) return `${origin}/${release.digest.replace(':', '-')}/${encodePath(file)}`;
}

function cover({ creation: c, icon }: Card, origin: string, featured = false) {
  const shot = screenshot(c, origin);
  const initial = esc(c.name[Symbol.iterator]().next().value);
  const media = shot || icon;
  return `<span class="portal" aria-hidden="true"><span class="cover"><span>${initial}</span>${media ? `<img src="${esc(media)}" alt="" width="640" height="360" ${featured ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" ${shot ? 'data-cover' : 'data-game-icon'}>` : ''}</span></span>`;
}

function warning(c: Creation) {
  if (c.health && !c.health.ok) return '<p class="warning">Unreachable</p>';
  if (c.releases.at(-1)?.check.ok === false) return '<p class="warning">Build failed checks</p>';
  return '';
}

function card(item: Card, origin: string, searchable = false) {
  const c = item.creation;
  const search = searchable ? ` data-search="${esc([c.name, c.creator, c.description, c.id, ...categoriesOf(c)].join(' '))}"` : '';
  return `<li${search}><a class="card" data-creation="${esc(c.id)}" href="${esc(gameHref(c))}">${cover(item, origin)}<strong>${esc(c.name)}</strong>${warning(c)}</a></li>`;
}

// Two lengths of the same frieze meet as the first herd gives way to the next.
const herd = '<div class="herd"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';
const crossing = `<div class="crossing" aria-hidden="true"><div class="procession">${herd}${herd}</div></div>`;

function feature(item: Card, origin: string) {
  const c = item.creation;
  const href = esc(gameHref(c));
  const line = c.description?.split(/(?<=[.!?])\s/, 1)[0];
  return `<section class="feature" data-creation="${esc(c.id)}" aria-labelledby="featured-title">
<a class="feature-media" href="${href}" tabindex="-1" aria-hidden="true">${cover(item, origin, true)}</a>
<div class="feature-body"><p class="label">Featured</p><h2 id="featured-title"><a href="${href}">${esc(c.name)}</a></h2>
${line ? `<p>${esc(line)}</p>` : ''}${warning(c)}
<a class="button primary" href="${href}${c.kind === 'build' ? '#play' : ''}">${playIcon}Play</a></div>${crossing}</section>`;
}

// Limit repeated cards even when every category has a large catalog.
const rowSize = 4;
function groups(cards: Card[]) {
  const shelves = new Map<Category, Card[]>();
  for (const item of cards) {
    for (const k of categoriesOf(item.creation)) {
      const row = shelves.get(k);
      if (!row) shelves.set(k, [item]);
      else if (row.length < rowSize) row.push(item);
    }
  }
  return shelves;
}

function categoryLink(k: Category) {
  return `<a href="/category/${k}"><i class="animal" data-sign="${k}" aria-hidden="true"></i>${glyph(k)}${labels[k]}${glyph('arrow')}</a>`;
}

export function homePage(cards: Card[], origin: string) {
  const featured = cards.find((x) => screenshot(x.creation, origin)) ?? cards[0];
  if (!featured) return layout('Store', state('No games have been published yet.'), { section: 'store' });
  const rendered = new Map<Card, string>();
  function render(item: Card) {
    let html = rendered.get(item);
    if (!html) rendered.set(item, html = card(item, origin));
    return html;
  }
  const row = (list: Card[], heading: string) => `<section class="row"><div class="row-head">${heading}</div><ul class="grid">${list.map(render).join('')}</ul></section>`;
  const fresh = cards.slice(0, rowSize + 1).filter((x) => x !== featured).slice(0, rowSize);
  const shelves = groups(cards);
  let body = feature(featured, origin);
  if (fresh.length) body += row(fresh, `<h2>New</h2><a class="more" href="/games">All games ${glyph('arrow')}</a>`);
  if (shelves.size) body += '<div class="trail">';
  for (const k of CATEGORIES) {
    const list = shelves.get(k);
    if (list) body += row(list, `<h2>${categoryLink(k)}</h2>`);
  }
  if (shelves.size) body += '</div>';
  return layout('Store', body, { section: 'store', heading: '<h1 class="sr">Store</h1>' });
}

export function categoriesPage(cards: Card[]) {
  const shelves = groups(cards);
  const links = CATEGORIES.filter((k) => shelves.has(k)).map((k) => `<li>${categoryLink(k)}</li>`);
  const body = cards.length ? `<ul class="categories">${links.join('')}<li><a href="/games">${glyph('categories')}All games${glyph('arrow')}</a></li></ul>` : state('No games have been published yet.');
  return layout('Categories', body, { section: 'categories' });
}

export function listingPage(all: Card[], origin: string, category?: Category) {
  const cards = category ? all.filter(({ creation }) => creation.categories?.includes(category)) : all;
  const title = category ? labels[category] : 'All games';
  const heading = category ? `<a class="crumb" href="/categories">${glyph('back')}Categories</a><i class="animal" data-sign="${category}" aria-hidden="true"></i><h1>${glyph(category)}${title}</h1>` : '<h1>All games</h1>';
  const body = `<ul class="grid catalog">${cards.map((x) => card(x, origin, !category)).join('')}</ul>`;
  return layout(title, body + (cards.length ? '' : state(`No ${category ? title.toLowerCase() + ' ' : ''}games yet.`)), { section: category ? 'categories' : 'store', heading });
}

export function libraryPage() {
  return layout('Library', `<div id="library" aria-busy="true"><div role="status">${state('Loading games.', '<div class="camp" aria-hidden="true"></div>')}<a class="button primary" href="/">Find a game ${glyph('arrow')}</a></div><p hidden>Played on this device</p><ul class="grid"></ul></div>
<noscript>Enable JavaScript to see games played on this device.</noscript>
<section class="install"><h2>${glyph('install')}Install a game</h2><p>Choose <strong>Open as app</strong> on a game’s page. In the new tab, choose <strong>Install</strong> or <strong>Add to Home Screen</strong> from the browser’s menu if offered. On Android TV, Fire Stick, or Android phones, grab the <a href="/apk">Kadrum Android app (.apk)</a>.</p></section>`, { section: 'library' });
}

export interface ApkMeta {
  available: boolean;
  bytes?: number;
  sha256?: string;
}

export function apkPage(meta: ApkMeta) {
  const kb = meta.bytes ? `${Math.round(meta.bytes / 1024)} KB` : '~115 KB';
  const digest = meta.sha256 ? meta.sha256.slice(0, 12) : '';
  const download = meta.available
    ? `<a class="button primary apk-dl" href="/kadrum.apk" download="kadrum.apk" data-auto-dl="/kadrum.apk">${glyph('install')}Download kadrum.apk</a>`
    : `<p class="warning">APK build is not uploaded on this server yet.</p>`;
  const autoNote = meta.available ? '<p class="apk-auto">Download starts automatically — use the button above if it didn’t begin.</p>' : '';
  const body = `<section class="apk-hero">
<div class="apk-badge">${glyph('android')}<span>Android TV · Fire Stick · Phones</span></div>
<p class="apk-lead">A tiny native Android launcher (${esc(kb)}) that loads every Kadrum game live from the web — zero bloated downloads, automatic game updates, full Bluetooth/USB controller and TV remote support.</p>
<div class="apk-cta">${download}<a class="button" href="https://github.com/kubet/kadrum/tree/main/android" target="_blank" rel="noopener">${githubIcon}View source</a></div>${autoNote}
<dl class="apk-specs">
  <dt>Package</dt><dd><code>dev.kadrum.app</code></dd>
  <dt>Compatibility</dt><dd>Android 7.0+ (API 24–34) · Google TV, Android TV, Fire TV Stick, Mi TV Stick, Nvidia Shield, phones &amp; tablets</dd>
  <dt>Size</dt><dd>${esc(kb)}${digest ? ` · SHA-256 <code>${esc(digest)}…</code>` : ''}</dd>
  <dt>Controller</dt><dd>D-pad / Left Stick browse · <strong>A</strong> play · <strong>B</strong> back · <strong>LB/RB</strong> switch tabs · <strong>Select+Start</strong> exit game</dd>
</dl>
</section>
<section class="apk-steps">
  <article><h2>TV Stick Sideload</h2><p>Open the <strong>Downloader</strong> app on Fire TV or Android TV, enter <code>kadrum.dev/kadrum.apk</code>, and install. Kadrum appears on your TV home row with its own Leanback banner.</p></article>
  <article><h2>Android Phone &amp; Tablet</h2><p>Tap <strong>Download kadrum.apk</strong> above, open the downloaded file, and allow installing unknown apps for your browser when prompted.</p></article>
  <article><h2>Always Up to Date</h2><p>Games run live from <code>kadrum.dev</code> inside a hardware-accelerated WebGL shell with offline PWA caching, so new games and updates show up instantly.</p></article>
</section>`;
  return layout('Kadrum for Android & TV', body, {
    section: 'apk',
    description: 'Download the lightweight Kadrum APK for Android TV, Fire TV Stick, Google TV, and Android phones with full controller support.',
  });
}

export function makePage() {
  return layout('Make a game', `<section class="guide"><h2>Start with a playable game</h2><p>From a project folder, install the package and create your game.</p>
<pre>npm install -D @kadrum/cli playwright-core
npx kadrum new my-game</pre><h2>Check the build</h2><p>Edit the files in <code>my-game</code>, then capture covers and test offline play.</p>
<pre>npx kadrum shots my-game
npx kadrum pwa my-game
npx kadrum check my-game --profile kadrum,pwa --run --play</pre>
<h2>Publish</h2><p>Publishing signs the release. Keep a backup of <code>~/.kadrum/key.pem</code> to update your game. Curated directories require permission.</p>
<pre>npx kadrum publish my-game --directory https://kadrum.dev</pre></section>`, { section: 'make' });
}

export function notFoundPage(message: string) {
  return layout('Not found', `<section class="missing"><div class="night"><div>${mark}</div></div><h1>404</h1><p>${esc(message)}</p><a class="button primary" href="/">${glyph('back')}Back to Store</a></section>`, { heading: '' });
}

function gallery(c: Creation, shots: string[]) {
  if (!shots.length) return '';
  const nav = shots.length > 1
    ? '<div class="lightbox-nav"><button class="button" type="button" data-prev>Previous</button><span data-shot-count aria-live="polite"></span><button class="button" type="button" data-next>Next</button></div>'
    : '<span></span>';
  return `<ul class="gallery" aria-label="Screenshots">${shots.map((url, i) => {
    const u = esc(url);
    return `<li><a href="${u}" target="_blank" rel="noopener" data-shot><img src="${u}" alt="${esc(`${c.name}, screenshot ${i + 1} of ${shots.length}`)}" width="640" height="360" loading="lazy" decoding="async"></a></li>`;
  }).join('')}</ul>
<dialog class="lightbox" aria-label="${esc(`${c.name} screenshots`)}" data-lightbox><figure><img alt="" width="1280" height="720" data-lightbox-image>
<figcaption class="lightbox-bar">${nav}<form method="dialog"><button class="button">Close</button></form></figcaption></figure></dialog>`;
}

function player(c: Creation, origin: string) {
  const latest = c.releases.at(-1)!;
  // Play the release shown on the listing, outside the scope of any old
  // cache-first worker. Only "Open as app" needs a stable installation URL.
  const src = `${origin}/${latest.digest.replace(':', '-')}/${encodePath(latest.entry ?? c.entry ?? 'index.html')}`;
  return `<dialog class="player" aria-label="${esc(c.name)}" data-player><div class="viewport">
<div class="player-bar"><button data-back>${glyph('back')}<span>Back</span><em class="hint-key" data-exit-hint hidden></em></button><div class="player-meta"><strong>${esc(c.name)}</strong><span class="player-controls" data-controls-hint></span></div><button data-fullscreen hidden>${glyph('fullscreen')}<span>Fullscreen</span></button></div>
<div class="stage" data-play="${esc(src)}" data-id="${esc(c.id)}" data-build="${esc(latest.digest)}" data-name="${esc(c.name)}" data-inputs="${esc(c.input.join(','))}"><div role="status">${state('Loading game.')}</div></div></div></dialog>`;
}

export function creationPage(c: Creation, origin: string, remixes: Creation[], sessions: unknown[] | null, icon?: string) {
  const latest = c.releases.at(-1);
  const hosted = c.kind === 'build' && !!latest;
  const base = `${origin}/${encodeURIComponent(c.id)}/`;
  const shots = latest?.screenshots?.map((path) => `${origin}/${latest.digest.replace(':', '-')}/${encodePath(path)}`) ?? [];
  const cats = categoriesOf(c);
  const actions = hosted
    ? `<button class="button primary" data-launch>${playIcon}Play</button><a class="app" href="${esc(base)}" target="_blank" rel="noopener">Open as app ${glyph('open')}</a>`
    : `<a class="button primary" href="${esc(c.url)}" rel="noopener" target="_blank" data-outbound="${esc(c.id)}">${playIcon}Play on ${esc(new URL(c.url!).hostname)}</a>`;
  const facts = [
    c.creator !== 'unknown' ? `<dt>Creator</dt><dd>${esc(c.creator)}</dd>` : '',
    c.input.length ? `<dt>Controls</dt><dd>${esc(c.input.join(', '))}</dd>` : '',
    `<dt>Released</dt><dd>${date(c.createdAt)}</dd>`,
    c.source && /^https?:\/\//i.test(c.source) ? `<dt>Source</dt><dd><a href="${esc(c.source)}">View source</a> ${esc(c.license)}</dd>` : '',
    c.remixOf ? `<dt>Remix of</dt><dd><a href="${esc(/^https?:\/\//i.test(c.remixOf) ? c.remixOf : `/c/${encodeURIComponent(c.remixOf)}`)}">${esc(c.remixOf)}</a></dd>` : '',
    c.remixAllowed ? '<dt>Remixing</dt><dd>Allowed</dd>' : '',
    remixes.length ? `<dt>Remixed by</dt><dd>${remixes.map((r) => `<a href="${esc(gameHref(r))}">${esc(r.name)}</a>`).join(', ')}</dd>` : '',
    sessions === null ? '' : `<dt>Live sessions</dt><dd>${sessions.length ? `${sessions.length} open` : 'None right now'}</dd>`,
  ].join('');
  const address = c.owner ? `@${c.owner}/${c.id}` : undefined;
  let releases = '';
  for (let i = c.releases.length - 1; i >= 0; i--) {
    const r = c.releases[i]!;
    const url = `${origin}/${r.digest.replace(':', '-')}/${encodePath(r.entry ?? c.entry ?? 'index.html')}`;
    releases += `<tr><td>${esc(r.version)}</td><td>${date(r.at)}</td><td><a href="${esc(url)}" target="_blank" rel="noopener" title="${esc(r.digest)}"><span class="sr">Play build </span>${esc(r.digest.replace(/^sha256:/, '').slice(0, 8))}</a></td><td>${r.check.ok ? 'Pass' : 'Failed'}</td></tr>`;
  }
  return layout(c.name, `<div class="game"><div class="feature-media">${cover({ creation: c, icon }, origin, true)}</div>
<section class="game-head"><div class="tags">${cats.map((k) => `<a class="tag" href="/category/${k}">${labels[k]}</a>`).join('')}</div><h1>${esc(c.name)}</h1>${c.description ? `<p class="game-desc">${esc(c.description)}</p>` : ''}${warning(c)}
<div class="actions">${actions}</div></section>${gallery(c, shots)}<dl>${facts}</dl></div>
${releases ? `<section class="releases"><h2>Releases</h2><table><thead><tr><th>Version</th><th>Date</th><th>Build</th><th>Check</th></tr></thead><tbody>${releases}</tbody></table></section>` : ''}
${address ? `<section class="address"><h2>Address</h2><a href="/api/names/${esc(address)}" title="Signed release history">${esc(address)}</a></section>` : ''}
${hosted ? player(c, origin) : ''}`, { description: c.description, player: hosted, section: 'store', heading: '' });
}
