// Shared by listings and game pages. The player imports this same browser module.
import type { Stage } from './store.js';

if (location.pathname === '/' && (location.hash === '#make' || location.hash === '#categories')) {
  location.replace('/' + location.hash.slice(1));
}

if ('serviceWorker' in navigator) {
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloaded || document.querySelector('dialog[data-player][open]')) return;
    swReloaded = true;
    location.reload();
  });
  void navigator.serviceWorker.register('/sw.js').then((reg) => reg.update()).catch(() => { /* The directory also works without offline caching. */ });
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
  if (!pending && motion.matches && !document.documentElement.classList.contains('tv-ui') && !document.querySelector('dialog[open]')) pending = requestAnimationFrame(light);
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

// Console-grade Controller & TV Remote Menu Engine (works in Android TV APK, browsers & Steam Deck).
{
  const rootEl = document.documentElement;
  const isApk = /KadrumTV|KadrumAndroid/i.test(navigator.userAgent);
  const isTvUa = /KadrumTV|Android TV|GoogleTV|AFT[A-Z0-9]|BRAVIA|SmartTV|Tizen|Web0S|SHIELD/i.test(navigator.userAgent);
  const isStandalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

  if (isApk) rootEl.classList.add('kadrum-app');
  if (isApk || isTvUa || isStandalone) rootEl.classList.add('tv-ui');

  // Controller hint bar (shown only while controller/TV cursor is active)
  const hints = document.createElement('div');
  hints.className = 'pad-hints';
  hints.setAttribute('aria-hidden', 'true');
  hints.innerHTML = '<span><b>A</b>Play</span><span><b>B</b>Back</span><span><b>LB/RB</b>Tabs</span>';
  document.body.append(hints);

  let selected: HTMLElement | null = null;
  let lastX = innerWidth / 2;

  function isVisible(el: HTMLElement): boolean {
    if (el.hidden || el.closest('[hidden]')) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  }

  function buildRows(): HTMLElement[][] {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) {
      const btns = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')).filter(isVisible);
      return btns.length ? [btns] : [];
    }

    const rows: HTMLElement[][] = [];
    const seen = new Set<HTMLElement>();
    const pushRow = (els: HTMLElement[]) => {
      const clean = els.filter((el) => !seen.has(el) && isVisible(el));
      if (!clean.length) return;
      clean.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      for (const el of clean) seen.add(el);
      rows.push(clean);
    };

    // 1. Featured Hero Play CTA or Game Detail Launch CTA
    const hero = Array.from(document.querySelectorAll<HTMLElement>(
      'section.feature a.primary, .game-head [data-launch], .game-head a.app, .apk-cta a'
    ));
    if (hero.length) pushRow(hero);

    // 2. Structured shelves & grids inside #content or #results
    const container = !results.hidden ? results : content;
    const shelves = Array.from(container.querySelectorAll<HTMLElement>('section.row, .gallery, .categories, ul.catalog, #library ul.grid'));
    if (shelves.length) {
      for (const shelf of shelves) {
        const items = Array.from(shelf.querySelectorAll<HTMLElement>('a.card, a[data-shot], .categories a, li > a[href]')).filter((el) => !seen.has(el) && isVisible(el));
        if (!items.length) continue;
        // Group items inside the shelf into horizontal visual rows (handles 2-col or 4-col wraps cleanly)
        const sorted = [...items].sort((a, b) => {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          return Math.abs(ra.top - rb.top) < 38 ? ra.left - rb.left : ra.top - rb.top;
        });
        let band: HTMLElement[] = [];
        let bandY = -Infinity;
        for (const el of sorted) {
          const y = el.getBoundingClientRect().top;
          if (!band.length || Math.abs(y - bandY) < 42) {
            if (!band.length) bandY = y;
            band.push(el);
          } else {
            pushRow(band);
            band = [el];
            bandY = y;
          }
        }
        if (band.length) pushRow(band);
      }
    }

    // 3. Fallback interactive links/buttons inside main (e.g. Library empty CTA, Make page)
    const fallback = Array.from(container.querySelectorAll<HTMLElement>('a.button, button.button:not([disabled])')).filter((el) => !seen.has(el) && isVisible(el));
    if (fallback.length) pushRow(fallback);

    // 4. Bottom / Sidebar Navigation Dock (always reachable via Down or LB/RB)
    const navItems = Array.from(document.querySelectorAll<HTMLElement>('nav a[href]')).filter(isVisible);
    if (navItems.length) pushRow(navItems);

    return rows;
  }

  let lastScrollMoveAt = 0;
  function setSelected(el: HTMLElement | null, scroll = true) {
    if (selected && selected !== el) selected.classList.remove('pad-selected');
    selected = el;
    if (!el) return;
    rootEl.classList.add('pad-active');
    el.classList.add('pad-selected');
    el.focus({ preventScroll: true });
    const r = el.getBoundingClientRect();
    lastX = r.left + r.width / 2;
    if (scroll && !el.closest('nav')) {
      const topSafe = 76;
      const bottomSafe = innerHeight - 92;
      if (r.top < topSafe || r.bottom > bottomSafe) {
        const now = performance.now();
        const rapid = now - lastScrollMoveAt < 260;
        lastScrollMoveAt = now;
        const targetY = Math.max(0, scrollY + r.top - (innerHeight - r.height) / 2);
        window.scrollTo({ top: targetY, behavior: rapid ? 'auto' : 'smooth' });
      }
    }
  }

  function ensureSelection(): HTMLElement | null {
    if (selected && document.contains(selected) && isVisible(selected)) return selected;
    const rows = buildRows();
    const first = rows[0]?.[0] ?? null;
    if (first) setSelected(first, false);
    return first;
  }

  function moveRowCol(dir: 'up' | 'down' | 'left' | 'right') {
    const rows = buildRows();
    if (!rows.length) return;
    const cur = selected && document.contains(selected) && isVisible(selected) ? selected : null;
    if (!cur) {
      setSelected(rows[0]![0]!);
      return;
    }
    let rIdx = -1, cIdx = -1;
    for (let i = 0; i < rows.length; i++) {
      const idx = rows[i]!.indexOf(cur);
      if (idx >= 0) { rIdx = i; cIdx = idx; break; }
    }
    if (rIdx < 0) {
      setSelected(rows[0]![0]!);
      return;
    }

    if (dir === 'left' || dir === 'right') {
      const row = rows[rIdx]!;
      const nextCol = Math.max(0, Math.min(row.length - 1, cIdx + (dir === 'right' ? 1 : -1)));
      setSelected(row[nextCol]!);
      return;
    }

    const nextRowIdx = Math.max(0, Math.min(rows.length - 1, rIdx + (dir === 'down' ? 1 : -1)));
    if (nextRowIdx === rIdx) return;
    const targetRow = rows[nextRowIdx]!;
    // Pick item in targetRow closest horizontally to lastX
    let best = targetRow[0]!;
    let bestDist = Infinity;
    for (const el of targetRow) {
      const r = el.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - lastX);
      if (d < bestDist) { bestDist = d; best = el; }
    }
    setSelected(best);
  }

  function cycleNavTab(delta: number) {
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('nav a[href]')).filter(isVisible);
    if (!links.length) return;
    const cur = links.findIndex((a) => a.getAttribute('aria-current') === 'page');
    const next = links[((cur < 0 ? 0 : cur) + delta + links.length) % links.length]!;
    next.click();
  }

  let lastDirAt = 0;
  let lastActAt = 0;
  function handleNav(cmd: string) {
    if (document.querySelector('dialog[data-player][open]')) {
      try { (window as unknown as { KadrumNative?: { setPlaying?: (v: boolean) => void } }).KadrumNative?.setPlaying?.(true); } catch {}
      return;
    }
    if (cmd === 'init') {
      ensureSelection();
      return;
    }
    const now = performance.now();
    rootEl.classList.add('pad-active');
    if (cmd === 'up' || cmd === 'down' || cmd === 'left' || cmd === 'right') {
      if (now - lastDirAt < 110) return;
      lastDirAt = now;
      moveRowCol(cmd);
    } else if (cmd === 'ok') {
      if (now - lastActAt < 220) return;
      lastActAt = now;
      const el = ensureSelection();
      el?.click();
    } else if (cmd === 'back') {
      if (now - lastActAt < 220) return;
      lastActAt = now;
      const lb = document.querySelector<HTMLDialogElement>('dialog[data-lightbox][open]');
      if (lb) lb.close();
      else if (input.value) { clearSearch(); input.blur(); }
      else if (location.pathname !== '/') history.back();
    } else if (cmd === 'prevTab') {
      if (now - lastActAt < 220) return;
      lastActAt = now;
      cycleNavTab(-1);
    } else if (cmd === 'nextTab') {
      if (now - lastActAt < 220) return;
      lastActAt = now;
      cycleNavTab(1);
    }
  }

  // Expose native hook for Android TV / Stick APK (MainActivity KeyEvent + MotionEvent bridge)
  (window as unknown as { __kadrumNav?: (cmd: string) => void }).__kadrumNav = handleNav;

  // Hide console cursor cleanly when mouse moves on desktop
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (selected) { selected.classList.remove('pad-selected'); selected = null; }
    rootEl.classList.remove('pad-active');
  }, { passive: true });

  // Keyboard / TV Remote arrow navigation
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[data-player][open]')) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); handleNav('right'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); handleNav('left'); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); handleNav('down'); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); handleNav('up'); }
    else if (e.key === 'Enter' && rootEl.classList.contains('pad-active')) { e.preventDefault(); handleNav('ok'); }
    else if (e.key === 'BrowserBack' || e.key === 'GoBack') { e.preventDefault(); handleNav('back'); }
  });

  // Always-ready Gamepad poller (covers Chrome, Firefox, Edge, Steam Deck & TV WebViews)
  const prevBtns = new Set<number>();
  let padCooldown = 0;
  let padLast = performance.now();
  const padEdge = (p: Gamepad, idx: number) => {
    const down = !!p.buttons[idx]?.pressed;
    const was = prevBtns.has(idx);
    if (down) prevBtns.add(idx); else prevBtns.delete(idx);
    return down && !was;
  };
  function pollShellPad(now: number) {
    const dt = Math.min(0.1, (now - padLast) / 1000);
    padLast = now;
    if (!document.hidden && !document.querySelector('dialog[data-player][open]')) {
      let pad: Gamepad | null = null;
      try {
        for (const gp of navigator.getGamepads?.() ?? []) if (gp?.connected) { pad = gp; break; }
      } catch { /* Sandboxed */ }
      if (pad) {
        if (!rootEl.classList.contains('tv-ui')) rootEl.classList.add('tv-ui');
        if (!selected) ensureSelection();
        padCooldown = Math.max(0, padCooldown - dt);
        const ax = Math.abs(pad.axes[0] || 0) > 0.42 ? pad.axes[0]! : (Math.abs(pad.axes[6] || 0) > 0.42 ? pad.axes[6]! : 0);
        const ay = Math.abs(pad.axes[1] || 0) > 0.42 ? pad.axes[1]! : (Math.abs(pad.axes[7] || 0) > 0.42 ? pad.axes[7]! : 0);
        const dx = pad.buttons[15]?.pressed || ax > 0.42 ? 1 : pad.buttons[14]?.pressed || ax < -0.42 ? -1 : 0;
        const dy = pad.buttons[13]?.pressed || ay > 0.42 ? 1 : pad.buttons[12]?.pressed || ay < -0.42 ? -1 : 0;
        if (padCooldown <= 0) {
          if (dy < 0) { handleNav('up'); padCooldown = 0.18; }
          else if (dy > 0) { handleNav('down'); padCooldown = 0.18; }
          else if (dx < 0) { handleNav('left'); padCooldown = 0.18; }
          else if (dx > 0) { handleNav('right'); padCooldown = 0.18; }
        }
        if (padEdge(pad, 0)) handleNav('ok');
        if (padEdge(pad, 1)) handleNav('back');
        if (padEdge(pad, 4)) handleNav('prevTab');
        if (padEdge(pad, 5)) handleNav('nextTab');
      } else {
        prevBtns.clear();
      }
    }
    requestAnimationFrame(pollShellPad);
  }
  let padLoopRunning = false;
  function startPadLoop() {
    if (padLoopRunning) return;
    padLoopRunning = true;
    padLast = performance.now();
    requestAnimationFrame(pollShellPad);
  }
  addEventListener('gamepadconnected', startPadLoop);
  if (isTvUa) {
    startPadLoop();
    requestAnimationFrame(() => ensureSelection());
  } else {
    if (isApk) startPadLoop();
    const padWake = setInterval(() => {
      if (padLoopRunning) { clearInterval(padWake); return; }
      try {
        if ([...(navigator.getGamepads?.() ?? [])].some((gp) => gp?.connected)) startPadLoop();
      } catch { /* Ignore */ }
    }, 350);
  }

  // Auto-start APK download when visiting /apk while keeping the guide page visible.
  const autoDl = document.querySelector<HTMLAnchorElement>('a[data-auto-dl]');
  if (autoDl && !isApk && !new URLSearchParams(location.search).has('noauto')) {
    const href = autoDl.dataset.autoDl!;
    setTimeout(() => { location.assign(href); }, 450);
  }
}
