/** Temporary FYP theme previews — swap CSS variables on <html>. */

export type ThemePreviewId = 'current' | 'deep-ocean';

export interface ThemePreview {
  id: ThemePreviewId;
  label: string;
  vars: Record<string, string>;
}

function theme(
  id: ThemePreviewId,
  label: string,
  v: {
    bg: string;
    surface: string;
    border: string;
    text: string;
    text2: string;
    accent: string;
    accentInk: string;
    alert: string;
    alertInk: string;
  },
): ThemePreview {
  return {
    id,
    label,
    vars: {
      '--bg': v.bg,
      '--surface': v.surface,
      '--border': v.border,
      '--text': v.text,
      '--text-2': v.text2,
      '--accent': v.accent,
      '--accent-ink': v.accentInk,
      '--alert': v.alert,
      '--alert-ink': v.alertInk,
      '--hazard': `repeating-linear-gradient(45deg, ${v.alert} 0 8px, ${v.bg} 8px 16px)`,
      '--focus-ring': `0 0 0 2px ${v.accent}`,
    },
  };
}

export const THEME_PREVIEWS: ThemePreview[] = [
  theme('current', 'Original', {
    bg: '#0a0a0a',
    surface: '#161616',
    border: '#2a2a2a',
    text: '#ffffff',
    text2: '#a0a0a0',
    accent: '#ffc400',
    accentInk: '#0a0a0a',
    alert: '#ffc400',
    alertInk: '#0a0a0a',
  }),
  theme('deep-ocean', 'Deep Ocean', {
    bg: '#07121f',
    surface: '#0e2236',
    border: '#1c3a55',
    text: '#eaf4ff',
    text2: '#8ab0c4',
    accent: '#22d3ee',
    accentInk: '#04202a',
    alert: '#ffb020',
    alertInk: '#1a1000',
  }),
];

const STORAGE_KEY = 'hydroledger.themePreview';

export function readThemePreviewId(): ThemePreviewId {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (THEME_PREVIEWS.some((t) => t.id === v)) return v as ThemePreviewId;
  } catch {
    /* ignore */
  }
  return 'current';
}

export function applyThemePreview(id: ThemePreviewId): void {
  const themeDef = THEME_PREVIEWS.find((t) => t.id === id) ?? THEME_PREVIEWS[0];
  const root = document.documentElement;
  for (const [key, value] of Object.entries(themeDef.vars)) {
    root.style.setProperty(key, value);
  }
  root.dataset.themePreview = themeDef.id;
  try {
    localStorage.setItem(STORAGE_KEY, themeDef.id);
  } catch {
    /* ignore */
  }
}
