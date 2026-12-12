// Only hosted games need the player, capabilities and screenshot gallery.
import { mount, type TimelineEntry } from '@kadrum/host';
import { sessionsProvider } from '@kadrum/sessions';
import { track } from './client.js';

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
  const { play: src, id, build, name } = stage.dataset as { play: string; id: string; build: string; name?: string };
  button.addEventListener('click', () => {
    button.closest('.stage-cover')?.remove();
    track(id, 'launch', build);
    let continued: ReturnType<typeof setTimeout> | undefined;
    const prefix = `kadrum:${id}:`;
    const session = mount(stage, {
      src,
      name: 'kadrum-directory',
      title: name ?? document.title,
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
  // "Play" on a listing links here with #play: start right away.
  if (location.hash === '#play') {
    history.replaceState(null, '', location.pathname + location.search);
    button.click();
  }
}

// Screenshot gallery: links open the image on their own; with script, a dialog with previous/next.
const lightbox = document.querySelector<HTMLDialogElement>('[data-lightbox]');
const shots = [...document.querySelectorAll<HTMLAnchorElement>('a[data-shot]')];
if (lightbox && shots.length && typeof lightbox.showModal === 'function') {
  const image = lightbox.querySelector<HTMLImageElement>('[data-lightbox-image]')!;
  const count = lightbox.querySelector('[data-shot-count]');
  let current = 0;
  let opener: HTMLElement | null = null;
  const show = (i: number) => {
    current = (i + shots.length) % shots.length;
    image.src = shots[current]!.href;
    image.alt = shots[current]!.querySelector('img')?.alt ?? '';
    if (count) count.textContent = `${current + 1} / ${shots.length}`;
  };
  shots.forEach((a, i) =>
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      opener = a;
      show(i);
      lightbox.showModal();
    }),
  );
  lightbox.querySelector('[data-prev]')?.addEventListener('click', () => show(current - 1));
  lightbox.querySelector('[data-next]')?.addEventListener('click', () => show(current + 1));
  lightbox.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(current - 1);
    if (e.key === 'ArrowRight') show(current + 1);
  });
  // A click on the backdrop lands on the dialog element itself.
  lightbox.addEventListener('click', (e) => { if (e.target === lightbox) lightbox.close(); });
  lightbox.addEventListener('close', () => opener?.focus());
}
