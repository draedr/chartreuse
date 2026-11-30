import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** M3 theme preferences, persisted per browser (see index.html pre-paint script). */
export type ColorScheme = 'light' | 'dark' | 'auto';
export type ThemeVariant = 'tonal-spot' | 'vibrant' | 'expressive' | 'fidelity' | 'neutral' | 'content';
export type ContrastLevel = 'standard' | 'medium' | 'high';

export interface ThemePrefs {
  seed: string;
  scheme: ColorScheme;
  variant: ThemeVariant;
  contrast: ContrastLevel;
}

export const THEME_STORAGE_KEY = 'chartreuse-theme';

export const DEFAULT_THEME: ThemePrefs = {
  seed: '#d97757',
  scheme: 'auto',
  variant: 'tonal-spot',
  contrast: 'standard',
};

/** Seed presets offered on the Settings page. */
export const SEED_PRESETS: { name: string; color: string }[] = [
  { name: 'Terracotta', color: '#d97757' },
  { name: 'Chartreuse', color: '#8fb339' },
  { name: 'Forest', color: '#386a20' },
  { name: 'Ocean', color: '#0061a4' },
  { name: 'Violet', color: '#6750a4' },
  { name: 'Rose', color: '#b5446e' },
  { name: 'Amber', color: '#c08b00' },
  { name: 'Slate', color: '#5b6770' },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

export function loadThemePrefs(): ThemePrefs {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return { ...DEFAULT_THEME, scheme: raw }; // legacy
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw) as Partial<ThemePrefs>;
    return {
      seed: typeof parsed.seed === 'string' && HEX.test(parsed.seed) ? parsed.seed : DEFAULT_THEME.seed,
      scheme: parsed.scheme === 'light' || parsed.scheme === 'dark' ? parsed.scheme : 'auto',
      variant: (parsed.variant as ThemeVariant) ?? DEFAULT_THEME.variant,
      contrast: (parsed.contrast as ContrastLevel) ?? DEFAULT_THEME.contrast,
    };
  } catch {
    return DEFAULT_THEME;
  }
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

function resolveDark(scheme: ColorScheme): boolean {
  return scheme === 'dark' || (scheme === 'auto' && darkQuery().matches);
}

/** Pushes prefs onto the document-level <m3e-theme> and the html element. */
function applyTheme(prefs: ThemePrefs, dark: boolean): void {
  const el = document.getElementById('app-theme');
  if (el) {
    el.setAttribute('color', prefs.seed);
    el.setAttribute('scheme', prefs.scheme);
    el.setAttribute('variant', prefs.variant);
    el.setAttribute('contrast', prefs.contrast);
  }
  const root = document.documentElement;
  // `.dark` keeps Tailwind `dark:` utilities and markdown styles in sync.
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.backgroundColor = '';
}

interface ThemeContextValue {
  prefs: ThemePrefs;
  /** Effective dark mode (resolves `auto` against the OS). */
  dark: boolean;
  update: (patch: Partial<ThemePrefs>) => void;
  /** Quick header toggle: flips between explicit light and dark. */
  toggleDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<ThemePrefs>(loadThemePrefs);
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);

  useEffect(() => {
    const mq = darkQuery();
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const dark = prefs.scheme === 'auto' ? systemDark : prefs.scheme === 'dark';

  useEffect(() => {
    applyTheme(prefs, dark);
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(prefs));
  }, [prefs, dark]);

  const update = useCallback((patch: Partial<ThemePrefs>) => {
    setPrefs((p) => ({ ...p, ...patch }));
  }, []);

  const toggleDark = useCallback(() => {
    setPrefs((p) => ({ ...p, scheme: resolveDark(p.scheme) ? 'light' : 'dark' }));
  }, []);

  const value = useMemo(() => ({ prefs, dark, update, toggleDark }), [prefs, dark, update, toggleDark]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useAppTheme must be used inside <ThemeProvider>');
  return ctx;
}
