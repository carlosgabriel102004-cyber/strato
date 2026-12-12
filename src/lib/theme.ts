import { useCallback, useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'strato:theme';

const systemDark = () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
const resolve = (pref: ThemePref) => (pref === 'dark' || (pref === 'system' && systemDark()) ? 'dark' : 'light');

const readPref = (): ThemePref => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
};

/** Tema claro/escuro. O script no index.html já aplica antes de desenhar; aqui só troca e acompanha o sistema. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(readPref);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => resolve(readPref()));

  useEffect(() => {
    const apply = () => {
      const t = resolve(pref);
      document.documentElement.dataset.theme = t;
      setTheme(t);
    };
    apply();
    if (pref !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);

  const toggle = useCallback(() => {
    const next: ThemePref = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch { /* sem memória */ }
    setPref(next);
  }, [theme]);

  return { theme, pref, toggle };
}
