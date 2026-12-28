import { useCallback, useEffect, useSyncExternalStore } from 'react';

/**
 * Small client-side preferences kept in localStorage (no server round-trip, per browser).
 * The theme key and values must match public/theme-init.js, which applies the theme before first paint.
 */
export type ThemePref = 'system' | 'light' | 'dark';
const THEME_KEY = 'gitvault-theme';
const SIDEBAR_KEY = 'gitvault-sidebar';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === SIDEBAR_KEY) l(); };
  window.addEventListener('storage', onStorage); // other tabs
  return () => { listeners.delete(l); window.removeEventListener('storage', onStorage); };
};

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* storage blocked: the choice lasts for this page only */ }
  emit();
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && media().matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

const readTheme = (): ThemePref => {
  const v = read(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
};

/** The saved theme preference, the theme actually shown, and a setter. Follows OS changes in "system" mode. */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, readTheme);
  const systemDark = useSyncExternalStore(
    (l) => { const m = media(); m.addEventListener('change', l); return () => m.removeEventListener('change', l); },
    () => media().matches,
  );
  useEffect(() => applyTheme(pref), [pref, systemDark]);
  const setPref = useCallback((p: ThemePref) => write(THEME_KEY, p), []);
  return { pref, resolved: pref === 'dark' || (pref === 'system' && systemDark) ? 'dark' as const : 'light' as const, setPref };
}

/** Whether the desktop sidebar is collapsed to icons. */
export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, () => read(SIDEBAR_KEY) === 'collapsed');
  const setCollapsed = useCallback((c: boolean) => write(SIDEBAR_KEY, c ? 'collapsed' : 'expanded'), []);
  return { collapsed, setCollapsed };
}
