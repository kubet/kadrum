// Only hosted games need the player, capabilities and screenshot gallery.
import { mount, type TimelineEntry } from '@kadrum/host';
import { sessionsProvider } from '@kadrum/sessions';
import { remember, track } from './client.js';

const stage = document.querySelector<HTMLElement>('[data-play]');
const player = stage?.closest<HTMLDialogElement>('[data-player]');
const fullscreen = player?.querySelector<HTMLButtonElement>('[data-fullscreen]');
if (player && fullscreen && document.fullscreenEnabled) {
  const viewport = player.querySelector<HTMLElement>('.viewport')!;
  const label = fullscreen.querySelector('span')!;
  fullscreen.hidden = false;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === viewport) await document.exitFullscreen();
      else await viewport.requestFullscreen();
    } catch {
      label.textContent = 'Fullscreen unavailable';
    }
  });
  document.addEventListener('fullscreenchange', () => {
    label.textContent = document.fullscreenElement === viewport ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.setAttribute('aria-pressed', String(document.fullscreenElement === viewport));
  });
}
type InputMode = 'gamepad' | 'desktop' | 'touch';
type ControlHint = [string, string][];

const GAME_HINTS: Record<string, Record<InputMode, ControlHint>> = {
  bobsalt: {
    gamepad: [['LS', 'Walk'], ['RS', 'Look'], ['A', 'Cast / Hook'], ['X', 'Lure'], ['Menu', 'Bag']],
    desktop: [['WASD', 'Walk'], ['Mouse', 'Look'], ['Click', 'Cast'], ['Q', 'Lure'], ['Tab', 'Bag']],
    touch: [['Drag', 'Walk / Look'], ['Hold', 'Cast']],
  },
  sunskipper: {
    gamepad: [['LS', 'Fly'], ['A / RB', 'Roll'], ['Menu', 'Pause']],
    desktop: [['Arrows / Mouse', 'Fly'], ['Space', 'Roll'], ['P', 'Pause']],
    touch: [['Drag', 'Fly'], ['Tap', 'Roll']],
  },
  'afterglow-arcade': {
    gamepad: [['LS / D-pad', 'Move'], ['A', 'Slam'], ['RB', 'Turbo'], ['Menu', 'Pause']],
    desktop: [['Mouse / Arrows', 'Move'], ['Click / Space', 'Slam'], ['Shift', 'Turbo']],
    touch: [['Drag', 'Move'], ['Tap', 'Slam']],
  },
  'volt-runner': {
    gamepad: [['A', 'Jump'], ['B / Down', 'Stomp'], ['Menu', 'Pause']],
    desktop: [['Space / Up', 'Jump'], ['Down', 'Stomp'], ['P', 'Pause']],
    touch: [['Tap', 'Jump'], ['Swipe Down', 'Stomp']],
  },
  'rink-rivals': {
    gamepad: [['LS', 'Move'], ['RS', 'P2'], ['Menu', 'Pause']],
    desktop: [['Mouse / Arrows', 'Move'], ['WASD', 'P2'], ['P', 'Pause']],
    touch: [['Drag', 'Striker']],
  },
};

function escHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

const button = document.querySelector<HTMLButtonElement>('[data-launch]');
if (stage && button && player) {
  const { play: src, id, build, name, inputs = '' } = stage.dataset as { play: string; id: string; build: string; name?: string; inputs?: string };
  const loading = stage.querySelector<HTMLElement>('[role=status]')!;
  const back = player.querySelector<HTMLButtonElement>('[data-back]')!;
  const exitHint = player.querySelector<HTMLElement>('[data-exit-hint]');
  const controlsHint = player.querySelector<HTMLElement>('[data-controls-hint]');

  const isApkOrTv = () => document.documentElement.classList.contains('tv-ui') || /KadrumTV|Android TV|GoogleTV|AFT[A-Z0-9]|SHIELD/i.test(navigator.userAgent);
  const hasConnectedPad = () => {
    try { return [...(navigator.getGamepads?.() ?? [])].some((g) => g?.connected); } catch { return false; }
  };
  let activeMode: InputMode = (isApkOrTv() || hasConnectedPad())
    ? 'gamepad'
    : (matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop');

  const renderControlHints = (mode: InputMode) => {
    activeMode = mode;
    if (exitHint) {
      if (mode === 'gamepad') {
        exitHint.textContent = document.documentElement.classList.contains('kadrum-app') ? 'View ×2' : 'Select+Start';
        exitHint.hidden = false;
      } else if (mode === 'desktop') {
        exitHint.textContent = 'Esc';
        exitHint.hidden = false;
      } else {
        exitHint.hidden = true;
      }
    }
    if (!controlsHint) return;
    const preset = GAME_HINTS[id]?.[mode];
    const items: ControlHint = preset ?? (
      mode === 'gamepad'
        ? [['LS / D-pad', 'Move'], ['A', 'Action'], ['Menu', 'Pause']]
        : mode === 'touch'
          ? [['Touch', 'Play']]
          : inputs.includes('mouse')
            ? [['Mouse / Keys', 'Play'], ['Esc', 'Exit']]
            : [['Arrows / Space', 'Play']]
    );
    controlsHint.innerHTML = items.map(([k, lbl]) => `<span><b>${escHtml(k)}</b>${escHtml(lbl)}</span>`).join('');
  };
  renderControlHints(activeMode);

  // Keep browser Back, the player's Back button and Escape on the same history path.
  const closePlayer = () => {
    if (player.open) player.close();
    if (location.hash === '#play') history.back();
  };
  back.addEventListener('click', closePlayer);
  player.addEventListener('cancel', (event) => {
    event.preventDefault();
    closePlayer();
  });
  const aperture = document.querySelector<HTMLElement>('.game .cover')!;
  const enter = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = aperture.getBoundingClientRect();
    const bounds = player.getBoundingClientRect();
    if (!box.width || box.bottom <= 0 || box.top >= bounds.height) return;
    // Keep the frame at its final size from the start. Only its window grows.
    const maskImage = getComputedStyle(aperture).maskImage;
    const windowAt = (scale: number) => ({
      maskImage, maskRepeat: 'no-repeat',
      maskSize: `${box.width * scale}px ${box.height * scale}px`,
      maskPosition: `${box.left - box.width * (scale - 1) / 2}px ${box.top - box.height * (scale - 1) / 2}px`,
    });
    const zoom = 2.6 * Math.max(bounds.width / box.width, bounds.height / box.height);
    const timing = { duration: 640, easing: 'cubic-bezier(.5,0,.29,1)' };
    const scales = [1, 1.48, zoom];
    const rim = aperture.parentElement!.animate(scales.map((scale) => ({ transform: `scale(${scale})` })), timing);
    const opening = player.animate(scales.map(windowAt), timing);
    player.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1, offset: .65 }, { opacity: 1 }], timing);
    opening.oncancel = () => rim.cancel();
  };
  const setNativePlaying = (on: boolean) => {
    try {
      (window as unknown as { KadrumNative?: { setPlaying?: (v: boolean) => void } }).KadrumNative?.setPlaying?.(on);
    } catch { /* Non-APK browser */ }
  };
  const launch = () => {
    if (player.open) return;
    player.showModal();
    setNativePlaying(true);
    enter();
    loading.hidden = false;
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
          remember(id);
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
    const postPad = (axes: number[], mask: number) => {
      if (activeMode !== 'gamepad') renderControlHints('gamepad');
      try {
        session.iframe.contentWindow?.postMessage({ kadrum: 1, type: 'pad', axes, mask }, '*');
      } catch { /* Detached */ }
    };
    const hostWin = window as unknown as { __kadrumHostPad?: (axes: number[], mask: number) => void };
    hostWin.__kadrumHostPad = postPad;

    session.iframe.addEventListener('load', () => {
      loading.hidden = true;
      setNativePlaying(true);
      session.iframe.focus();
      track(id, 'loaded', build);
    }, { once: true });
    session.iframe.focus();
    const controller = new AbortController();
    const { signal } = controller;
    addEventListener('gamepadconnected', () => renderControlHints('gamepad'), { signal });
    addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && activeMode !== 'touch') renderControlHints('touch');
      else if (e.pointerType === 'mouse' && !isApkOrTv() && activeMode !== 'desktop') renderControlHints('desktop');
    }, { signal, passive: true });
    addEventListener('keydown', (e) => {
      if (e.key === 'BrowserBack' || e.key === 'GoBack') { e.preventDefault(); history.back(); return; }
      if (!isApkOrTv() && activeMode !== 'desktop' && e.key.length === 1) renderControlHints('desktop');
    }, { signal });
    addEventListener('blur', () => { if (!document.hasFocus()) session.control('pause'); }, { signal });
    addEventListener('focus', () => session.control('resume'), { signal });
    addEventListener('pagehide', () => setNativePlaying(false), { signal });
    let exitHold = 0;
    let lastMask = -1;
    let lastAxisKey = '';
    let padRaf = 0;
    const isApkShell = document.documentElement.classList.contains('kadrum-app');
    const forwardBrowserPad = () => {
      if (!player.open || isApkShell) return;
      try {
        for (const gp of navigator.getGamepads?.() ?? []) {
          if (!gp?.connected) continue;
          let mask = 0;
          for (let i = 0; i < 17; i++) if (gp.buttons[i]?.pressed) mask |= (1 << i);
          // Normalize Android HID hat axes (6,7) into standard D-pad bits (12..15)
          const hx = gp.axes[6] || 0, hy = gp.axes[7] || 0;
          if (hy < -0.5) mask |= (1 << 12);
          if (hy > 0.5) mask |= (1 << 13);
          if (hx < -0.5) mask |= (1 << 14);
          if (hx > 0.5) mask |= (1 << 15);
          const a0 = Math.abs(gp.axes[0] || 0) > 0.12 ? Math.round(gp.axes[0]! * 100) / 100 : 0;
          const a1 = Math.abs(gp.axes[1] || 0) > 0.12 ? Math.round(gp.axes[1]! * 100) / 100 : 0;
          const a2 = Math.abs(gp.axes[2] || 0) > 0.12 ? Math.round(gp.axes[2]! * 100) / 100 : 0;
          const a3 = Math.abs(gp.axes[3] || 0) > 0.12 ? Math.round(gp.axes[3]! * 100) / 100 : 0;
          const axisKey = `${a0},${a1},${a2},${a3}`;
          if (mask !== lastMask || axisKey !== lastAxisKey) {
            lastMask = mask;
            lastAxisKey = axisKey;
            postPad([a0, a1, a2, a3], mask);
          }
          break;
        }
      } catch { /* Ignore */ }
      padRaf = requestAnimationFrame(forwardBrowserPad);
    };
    if (!isApkShell) padRaf = requestAnimationFrame(forwardBrowserPad);
    const exitPoll = setInterval(() => {
      try {
        for (const gp of navigator.getGamepads?.() ?? []) {
          if (!gp?.connected) continue;
          if (gp.buttons[16]?.pressed) { history.back(); return; }
          if (gp.buttons[8]?.pressed && gp.buttons[9]?.pressed) {
            exitHold += 100;
            if (exitHold >= 550) { history.back(); return; }
          } else {
            exitHold = 0;
          }
          break;
        }
      } catch { /* Ignore */ }
    }, 100);
    player.addEventListener('close', () => {
      setNativePlaying(false);
      if (hostWin.__kadrumHostPad === postPad) delete hostWin.__kadrumHostPad;
      cancelAnimationFrame(padRaf);
      for (const animation of player.getAnimations()) animation.cancel();
      if (document.fullscreenElement) void document.exitFullscreen();
      clearInterval(exitPoll);
      controller.abort();
      clearTimeout(continued);
      session.destroy();
      button.focus();
    }, { once: true });
  };
  button.addEventListener('click', () => {
    history.pushState(null, '', '#play');
    launch();
  });
  addEventListener('popstate', () => {
    if (location.hash === '#play') launch();
    else if (player.open) player.close();
  });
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
