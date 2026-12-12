// Browser code for directory pages. Bundled to dist/client.js.
import { mount, type TimelineEntry } from '@kadrum/host';
import { sessionsProvider } from '@kadrum/sessions';

type Stage = 'impression' | 'outbound' | 'launch' | 'loaded' | 'interactive' | 'gameplay-start' | 'continued' | 'complete';

// One visit per tab session, so a listing impression and the launch on the detail page join up.
const visit = sessionStorage.getItem('kadrum.visit') ?? crypto.randomUUID();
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

// Impressions: a card counts once it is at least half visible.
const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      track(el.dataset.creation!, 'impression');
      seen.unobserve(el);
    }
  },
  { threshold: 0.5 },
);
document.querySelectorAll<HTMLElement>('[data-creation]').forEach((el) => seen.observe(el));

document.querySelectorAll<HTMLAnchorElement>('a[data-outbound]').forEach((a) =>
  a.addEventListener('click', () => {
    track(a.dataset.outbound!, 'outbound');
    flush();
  }),
);

const stage = document.querySelector<HTMLElement>('[data-play]');
const button = document.querySelector<HTMLButtonElement>('[data-launch]');
if (stage && button) {
  const { play: src, id, build } = stage.dataset as { play: string; id: string; build: string };
  button.addEventListener('click', () => {
    button.remove();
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
    addEventListener('blur', () => session.control('pause'));
    addEventListener('focus', () => session.control('resume'));
  });
}
