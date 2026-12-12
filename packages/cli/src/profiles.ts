export interface Budget {
  bytes: number;
  severity: 'error' | 'warning' | 'info';
  /** What the number is: a platform limit, published guidance, or an eligibility threshold. */
  label: string;
}

export interface Profile {
  name: string;
  description: string;
  requireManifest: boolean;
  initial?: Budget[];
  total?: Budget[];
  network?: 'allowed' | 'forbidden';
  /** Installable and offline: web manifest, icons, service worker; with --run, offline start and installability. */
  pwa?: boolean;
  source?: string;
}

// Figures as published by each platform, checked 2026-12-12. See docs/strategy.md.
export const PROFILES: Record<string, Profile> = {
  kadrum: {
    name: 'kadrum',
    description: 'Kadrum host: manifest required.',
    requireManifest: true,
  },
  web: {
    name: 'web',
    description: 'Any static host: structural checks only.',
    requireManifest: false,
  },
  poki: {
    name: 'poki',
    description: 'Poki web guidance.',
    requireManifest: false,
    initial: [{ bytes: 5e6, severity: 'warning', label: 'Poki guidance: 5 MB initial download' }],
    total: [{ bytes: 8e6, severity: 'warning', label: 'Poki guidance: 8 MB total' }],
    source: 'https://developers.poki.com/guide/web-engine',
  },
  crazygames: {
    name: 'crazygames',
    description: 'CrazyGames upload limits.',
    requireManifest: false,
    initial: [
      { bytes: 50e6, severity: 'error', label: 'CrazyGames limit: 50 MB initial download' },
      { bytes: 20e6, severity: 'info', label: 'CrazyGames: 20 MB initial for mobile-homepage eligibility' },
    ],
    total: [{ bytes: 250e6, severity: 'error', label: 'CrazyGames limit: 250 MB total' }],
    source: 'https://docs.crazygames.com/',
  },
  pwa: {
    name: 'pwa',
    description: 'Installable app that starts offline, from any sub-path.',
    requireManifest: false,
    pwa: true,
    total: [{ bytes: 30e6, severity: 'warning', label: 'Kadrum guidance: 30 MB precached for offline play' }],
  },
  gamesnacks: {
    name: 'gamesnacks',
    description: 'GameSnacks: no external server or network calls.',
    requireManifest: false,
    network: 'forbidden',
  },
};

export function getProfile(name: string): Profile {
  if (!Object.hasOwn(PROFILES, name)) throw new Error(`Unknown profile "${name}". Available: ${Object.keys(PROFILES).join(', ')}.`);
  return PROFILES[name]!;
}
