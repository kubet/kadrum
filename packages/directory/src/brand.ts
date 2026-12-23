import type { Category } from '@kadrum/cli';

export const rock = '#191411';
export const ochre = '#ffb561';
const stroke = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const sun = 'M24 8.7c3.1-.1 5.4 2.3 5.3 5.3-.1 3-2.5 5.2-5.4 5.1-3-.1-5.1-2.4-5-5.4.1-2.9 2.2-4.9 5.1-5Z M24 3v2m-8 1 2 2m-8 6 4-.4m18-8-2 2m4 5 4-.4';
const figure = 'M24 19 23.5 28 24 34 15 40 14 45M24 34l9 5 2 5';
const arms = 'M5 17l3 10 9 2 6.5-1 8 1 9-4 2-10';
export const mark = `<svg aria-hidden="true" viewBox="0 0 48 48" ${stroke} stroke-width="3.6"><path d="${sun}"/><path d="${figure}"/><path d="${arms}"/></svg>`;

// Cut the six letters on the same baseline, leaving the joints a little uneven.
export const lettering = `<svg aria-hidden="true" viewBox="0 0 156 32" ${stroke} stroke-width="4.3"><path d="M3 4 3.4 29M18 4 4 17 19 29M25 29 34 4 43 29M29 20l10-.6M51 4l-.3 25 9-2 7-7 .4-9-7-6Z M76 29 75.5 4l11 .4L91 9l-1 5-13 5M82 18l11 11M101 4l.4 20 6 5 7-1 4-6-.5-18M128 29l1-25 11 15 12-15 1 25"/></svg>`;
export const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" ${stroke} stroke-width="3.6" color="${ochre}"><rect width="48" height="48" rx="8" fill="${rock}" stroke="none"/><path fill="#48291b" stroke="none" d="M1 22 2 6 8 1 43 2 27 9 23 8 19 14Z"/><path d="${sun} ${figure} ${arms}"/></svg>`;

const carvings: Record<Category, string> = {
  action: 'M15 3l2 1-1 2-2-1zM4 10l5-3 6 3 5-4M13 9l-4 6-6 1M10 14l6 1 2 6',
  arcade: 'M12 12l-1-2 3-1 2 3-2 4-5 1-4-5 2-6 7-3 6 5 1 7-5 6-9-1',
  puzzle: 'M4 4h6l-1 4 3 2 3-2-1-4h6v6l-4 1v3l4 1v5H4l1-6 4-1-1-3-4-1Z',
  racing: 'M4 5l7 7-7 7M13 4l7 8-7 8',
  sports: 'M14 4l3-2 3 2-1 3-4 1zM4 8l5 2 3 5 7-3M7 4l2 6 6 1M12 15l-4 5H3',
  shooter: 'M9 4l-5 4-1 6 5 6 7 1 6-6-1-5M12 12l9-9m-4 0h4v5',
  platformer: 'M3 20h6v-5h6V9h6M5 10l-1-4 4-2 2 4Z',
  strategy: 'M5 4l6 6m0-6-6 6M4 20l7-5 5 1 4-9m-5 2 5-3 1 5',
  simulation: 'M12 21l.5-10M12 16 5 14 3 8l6 1 3 5M13 10l2-5 6-2-2 6-6 2',
  adventure: 'M2 19l8-15 8 16-16-1m13-6 3-5 4 11M7 10l4 2 2-2',
  rpg: 'M5 5l7-2 7 2-1 10-6 6-6-6zM12 4v16M6 10h12',
  card: 'M5 4l13-1 1 17-13 1zM12 8l3 4-3 4-3-4z',
  word: 'M3 5l18-1-1 12-9 1-6 4 1-5-3-1ZM8 10v1m4-1v1m4-1v1',
  music: 'M10 17 9 5l11-2v12l-4 3-2-1 1-3 5-1M10 16l-5 1-2 3 4 1 3-4',
  casual: 'M3 9l4-4 4 2 3 2 4-4 3 2M3 16l4-4 4 2 3 3 4-4 3 2',
};
const symbols = {
  ...carvings,
  store: 'M3 12l2-6 7-3 7 3 2 6-1 8-6 1 .5-7-2.5-2-2.5 2 .5 7-6-1Z',
  library: 'M4 4l.4 16M9 3v17M14 5l2-1 5 15-3 1Z',
  categories: 'M3 4l6-1 1 7H3ZM15 3l6 6-8 1Zm-9 11 4 3-3 4-4-3ZM14 14l6-.5.7 7-7-.5Z',
  make: 'M4 20l2-6L17 3l4 4-11 11Z M13 7l4 4M6 14l4 4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6', back: 'M20 12H4l6-6m-6 6 6 6',
  close: 'M6 6l12 12M6 18 18 6', fullscreen: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  open: 'M14 4h6v6m0-6L10 14M9 5H4v15h15v-5', install: 'M12 3v12l5-5m-5 5-5-5M4 16v4h16v-4',
  android: 'M7 10a5 5 0 0 1 10 0v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1ZM8.5 5.5 7 3.5m8.5 2L17 3.5M4 11v5m16-5v5M9.5 18v3m5-3v3',
};
export const githubIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z"/></svg>';
export const glyph = (name: keyof typeof symbols) => `<svg aria-hidden="true" viewBox="0 0 24 24" ${stroke} stroke-width="1.9"><path d="${symbols[name]}"/></svg>`;
