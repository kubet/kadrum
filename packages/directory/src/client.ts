// Shared by listings and game pages. The player imports this same browser module.
import type { Stage } from './store.js';

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => { /* The directory also works without offline caching. */ });
}

// A missing icon or screenshot uncovers the generated art underneath.
for (const image of document.querySelectorAll<HTMLImageElement>('[data-game-icon], [data-cover]')) {
  image.addEventListener('error', () => { image.hidden = true; }, { once: true });
  if (image.complete && !image.naturalWidth) image.hidden = true;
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
