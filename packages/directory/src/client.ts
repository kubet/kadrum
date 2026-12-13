// Shared by listings and game pages. The player imports this same browser module.
import type { Stage } from './store.js';

if (location.pathname === '/' && (location.hash === '#make' || location.hash === '#categories')) {
  location.replace('/' + location.hash.slice(1));
}

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => { /* The directory also works without offline caching. */ });
}

// A missing icon or screenshot uncovers the generated art underneath.
function hideBroken(event: Event) {
  const image = event.target;
  if (image instanceof HTMLImageElement && image.matches('[data-game-icon], [data-cover]')) image.hidden = true;
}
document.addEventListener('error', hideBroken, true);
for (const image of document.querySelectorAll<HTMLImageElement>('[data-game-icon], [data-cover]')) {
  if (image.complete && !image.naturalWidth) image.hidden = true;
}

// A raking light on the wall, never a filter over the games or their controls.
const wall = document.querySelector<HTMLElement>('.wall')!;
const torch = wall.querySelector<HTMLElement>('.torch')!;
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const touch = matchMedia('(pointer: coarse)');
let pending = 0;
let pointerX = innerWidth / 2;
let pointerY = innerHeight / 2;
function light() {
  pending = 0;
  const box = wall.getBoundingClientRect();
  if (box.bottom <= 0) return;
  const x = touch.matches ? box.width * Math.min(1, scrollY / 240) : pointerX - box.left;
  const y = touch.matches ? innerHeight * .42 - box.top : pointerY - box.top;
  torch.style.setProperty('--x', `${x}px`);
  torch.style.setProperty('--y', `${y}px`);
}
function requestLight() {
  if (!pending && motion.matches && !document.querySelector('dialog[open]')) pending = requestAnimationFrame(light);
}
addEventListener('pointermove', (event) => {
  pointerX = event.clientX;
  pointerY = event.clientY;
  requestLight();
}, { passive: true });
addEventListener('scroll', requestLight, { passive: true });
const crossing = document.querySelector<HTMLElement>('.procession');
if (crossing) {
  const wake = () => {
    if (!motion.matches) return;
    for (const animation of crossing.getAnimations({ subtree: true })) {
      if (animation.playState === 'finished') animation.play();
    }
  };
  const feature = crossing.closest('.feature')!;
  feature.querySelector('.feature-media')!.addEventListener('pointerenter', wake);
  feature.addEventListener('focusin', wake);
  new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) wake();
  }, { threshold: .6 }).observe(crossing);
}

// One visit per tab session, so a listing impression and the launch on the detail page join up.
const newVisit = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
let visit: string;
try {
  visit = sessionStorage.getItem('kadrum.visit') ?? newVisit();
  sessionStorage.setItem('kadrum.visit', visit);
} catch {
  visit = newVisit(); // Blocking storage must not disable Play.
}
const device = /iPad|Tablet/i.test(navigator.userAgent) ? 'tablet' : /Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
const source = new URLSearchParams(location.search).get('src') ?? (document.referrer ? new URL(document.referrer).hostname : 'direct');
const queue: object[] = [];

export function track(c: string, stage: Stage, build?: string) {
  queue.push({ c, v: visit, stage, t: Date.now(), device, source, build });
}
function flush() {
  if (!queue.length) return;
  navigator.sendBeacon('/api/events', JSON.stringify(queue));
  queue.length = 0;
}
setInterval(flush, 5000);
addEventListener('pagehide', flush);

// A card counts once it is half visible, or when opened before the observer reports it.
const impressions = new Set<string>();
function impress(card: HTMLElement) {
  seen.unobserve(card);
  const id = card.dataset.creation!;
  if (impressions.has(id)) return;
  impressions.add(id);
  track(id, 'impression');
}
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.intersectionRatio >= 0.5) impress(entry.target as HTMLElement);
  }
}, { threshold: 0.5 });
document.querySelectorAll('[data-creation]').forEach((card) => seen.observe(card));
document.addEventListener('click', (e) => {
  const card = e.target instanceof Element && e.target.closest<HTMLElement>('[data-creation], [data-outbound]');
  if (!card) return;
  if (card.dataset.outbound) track(card.dataset.outbound, 'outbound');
  else impress(card);
  flush();
});

// Keep the index out of the initial Store transfer. Reuse the server-rendered All games
// cards, inert until displayed, so searching doesn't request artwork for every result.
type Item = { id: string; text: string; node: HTMLLIElement };
let catalog: Promise<Item[] | null> | undefined;
async function loadCatalog() {
  let list = document.querySelector('.catalog');
  if (!list || location.pathname !== '/games') {
    const response = await fetch('/games', { mode: 'same-origin', redirect: 'error' });
    if (!response.ok) throw new Error('Catalog unavailable');
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    list = template.content.querySelector('.catalog');
  }
  if (!list) throw new Error('Catalog missing');
  return Array.from(list.querySelectorAll<HTMLLIElement>('[data-search]'), (node) => ({
    id: node.querySelector<HTMLElement>('[data-creation]')!.dataset.creation!,
    text: node.dataset.search!.toLowerCase(), node,
  }));
}
function games() {
  return catalog ??= loadCatalog().catch(() => {
    catalog = undefined;
    return null;
  });
}

const input = document.querySelector<HTMLInputElement>('.search input')!;
const content = document.getElementById('content')!;
const results = document.getElementById('results')!;
const grid = results.querySelector('ul')!;
const status = results.querySelector<HTMLElement>('[role=status]')!;
let indexed = false;
async function search() {
  const query = input.value.trim().toLowerCase();
  content.hidden = !!query;
  results.hidden = !query;
  if (!query) return;
  const items = await games();
  if (query !== input.value.trim().toLowerCase()) return;
  if (!items) {
    status.querySelector('p')!.textContent = 'Games are unavailable right now.';
    return;
  }
  const words = query.split(/\s+/);
  let match = false;
  for (const [i, item] of items.entries()) {
    const node = indexed ? grid.children[i] as HTMLLIElement : item.node.cloneNode(true) as HTMLLIElement;
    node.hidden = !words.every((word) => item.text.includes(word));
    if (!node.hidden) match = true;
    if (!indexed) {
      grid.append(node);
      seen.observe(node.firstElementChild!);
    }
  }
  indexed = true;
  status.hidden = match;
  if (!match) status.querySelector('p')!.textContent = 'No games match this search.';
}
input.addEventListener('focus', games);
input.addEventListener('input', search);
function clearSearch() {
  input.value = '';
  void search();
}
document.querySelector('.search button')!.addEventListener('click', () => {
  clearSearch();
  input.focus();
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && e.target !== input && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    input.focus();
  }
  if (e.key === 'Escape' && e.target === input) {
    clearSearch();
    input.blur();
  }
});
addEventListener('pageshow', search);

// Only a gameplay-start signal counts. Never infer a play or an install from navigation.
const historyKey = 'kadrum.played';
function played() {
  const ids: unknown = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}
export function remember(id: string) {
  try {
    const ids = played();
    if (ids[0] !== id) localStorage.setItem(historyKey, JSON.stringify([id, ...ids.filter((other) => other !== id)]));
  } catch { /* Play still works when storage is blocked or full. */ }
}

const library = document.getElementById('library');
if (library) {
  const list = library.querySelector('ul')!;
  const note = library.querySelector<HTMLElement>('[role=status]')!;
  const update = async () => {
    let ids: string[];
    try {
      ids = played();
    } catch {
      note.hidden = false;
      note.querySelector('p')!.textContent = 'This browser can’t read your play history.';
      return;
    }
    const items = ids.length ? await games() : [];
    const byId = new Map(items?.map((item) => [item.id, item]));
    for (const card of list.querySelectorAll('[data-creation]')) seen.unobserve(card);
    list.replaceChildren();
    for (const id of ids) {
      const item = byId.get(id);
      if (!item) continue;
      byId.delete(id);
      const node = item.node.cloneNode(true) as HTMLLIElement;
      const card = node.querySelector('a')!;
      if (!list.childElementCount) {
        const link = document.createElement('a');
        link.href = card.href + '#play';
        link.className = 'button primary';
        link.textContent = 'Continue';
        node.append(link);
      }
      list.append(node);
      seen.observe(card);
    }
    note.hidden = !!list.childElementCount;
    library.querySelector<HTMLElement>(':scope > p')!.hidden = !note.hidden;
    note.querySelector('p')!.textContent = items ? 'Games that report play on this device appear here.' : 'Games are unavailable right now.';
  };
  addEventListener('pageshow', async () => {
    await update();
    library.removeAttribute('aria-busy');
  });
  addEventListener('storage', (event) => {
    if (!event.key || event.key === historyKey) void update();
  });
}
