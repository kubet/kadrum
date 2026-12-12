// Browser code for directory pages. Bundled to dist/client.js.
import { mount, type TimelineEntry } from '@kadrum/host';
import { sessionsProvider } from '@kadrum/sessions';

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => { /* The directory also works without offline caching. */ });
}

for (const image of document.querySelectorAll<HTMLImageElement>('[data-game-icon]')) {
  image.addEventListener('error', () => { image.hidden = true; }, { once: true });
  if (image.complete && !image.naturalWidth) image.hidden = true;
}

type Stage = 'impression' | 'outbound' | 'launch' | 'loaded' | 'interactive' | 'gameplay-start' | 'continued' | 'complete';

// One visit per tab session, so a listing impression and the launch on the detail page join up.
const visit = sessionStorage.getItem('kadrum.visit') ?? (
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')
);
sessionStorage.setItem('kadrum.visit', visit);
const device = /iPad|Tablet/i.test(navigator.userAgent) ? 'tablet' : /Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
const source = new URLSearchParams(location.search).get('src') ?? (document.referrer ? new URL(document.referrer).hostname : 'direct');
const queue: object[] = [];

function track(c: string, stage: Stage, build?: string) {
  queue.push({ c, v: visit, stage, t: Date.now(), device, source, ...(build ? { build } : {}) });
}
function flush() {
  if (!queue.length) return;
  navigator.sendBeacon('/api/events', JSON.stringify(queue.splice(0)));
}
setInterval(flush, 5000);
addEventListener('pagehide', flush);

// A card counts once it is half visible, or when opened before the observer reports it.
const impressions = new WeakSet<HTMLElement>();
function impress(card: HTMLElement) {
  if (impressions.has(card)) return;
  impressions.add(card);
  seen.unobserve(card);
  track(card.dataset.creation!, 'impression');
}
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.intersectionRatio >= 0.5) impress(entry.target as HTMLElement);
  }
}, { threshold: 0.5 });
document.querySelectorAll<HTMLElement>('a.card[data-creation]').forEach((card) => {
  seen.observe(card);
  card.addEventListener('click', () => {
    impress(card);
    flush();
  });
});

document.querySelectorAll<HTMLAnchorElement>('a[data-outbound]').forEach((a) =>
  a.addEventListener('click', () => {
    track(a.dataset.outbound!, 'outbound');
    flush();
  }),
);

const stage = document.querySelector<HTMLElement>('[data-play]');
const player = stage?.closest<HTMLElement>('[data-player]');
const fullscreen = player?.querySelector<HTMLButtonElement>('[data-fullscreen]');
if (player && fullscreen && document.fullscreenEnabled) {
  const label = fullscreen.querySelector('span')!;
  const status = player.querySelector('[role="status"]')!;
  fullscreen.disabled = false;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === player) await document.exitFullscreen();
      else await player.requestFullscreen();
    } catch {
      status.textContent = 'Fullscreen unavailable';
    }
  });
  document.addEventListener('fullscreenchange', () => {
    label.textContent = document.fullscreenElement === player ? 'Exit fullscreen' : 'Fullscreen';
    status.textContent = 'Game stage';
  });
}
const button = document.querySelector<HTMLButtonElement>('[data-launch]');
if (stage && button) {
  const { play: src, id, build } = stage.dataset as { play: string; id: string; build: string };
  button.addEventListener('click', () => {
    button.closest('.stage-cover')?.remove();
    track(id, 'launch', build);
    let continued: ReturnType<typeof setTimeout> | undefined;
    const prefix = `kadrum:${id}:`;
    const session = mount(stage, {
      src,
      name: 'kadrum-directory',
      title: document.title,
      providers: {
        storage: {
          get: (k) => localStorage.getItem(prefix + String(k)),
          set: (k, v) => localStorage.setItem(prefix + String(k), String(v)),
          remove: (k) => localStorage.removeItem(prefix + String(k)),
        },
        sessions: sessionsProvider(`${location.origin}/api/sessions`),
      },
      onTimeline(e: TimelineEntry) {
        if (e.stage === 'ready') track(id, 'interactive', build);
        if (e.stage === 'gameplay-start') {
          track(id, 'gameplay-start', build);
          continued ??= setTimeout(() => track(id, 'continued', build), 60_000);
        }
        if (e.stage === 'gameplay-stop' && continued !== undefined) {
          clearTimeout(continued);
          continued = undefined;
        }
        if (e.stage === 'complete') track(id, 'complete', build);
      },
    });
    session.iframe.addEventListener('load', () => track(id, 'loaded', build), { once: true });
    session.iframe.focus();
    addEventListener('blur', () => { if (!document.hasFocus()) session.control('pause'); });
    addEventListener('focus', () => session.control('resume'));
  });
}
