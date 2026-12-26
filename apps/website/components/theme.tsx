'use client';

import { Moon, Sun } from 'lucide-react';
import { useLayoutEffect } from 'react';

/** Runs in <head> before the first paint: the stored choice, else what the device asks for. */
export const THEME_SCRIPT = `(function(){var m=matchMedia('(prefers-color-scheme: dark)');function a(){var t;try{t=localStorage.getItem('theme')}catch(e){}var d=t?t==='dark':m.matches,h=document.documentElement;h.classList.toggle('dark',d);h.setAttribute('data-theme',d?'dark':'light')}a();m.addEventListener('change',a);window.__theme=a})()`;

const apply = () => (window as { __theme?: () => void }).__theme?.();

export function ThemeToggle({ label }: { label: string }) {
  // React in development drops what the script set on <html>; put it back.
  useLayoutEffect(() => {
    apply();
  }, []);
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => {
        const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
        try {
          localStorage.setItem('theme', next);
        } catch {
          return;
        }
        apply();
      }}
    >
      <Moon className="to-dark" size={18} aria-hidden />
      <Sun className="to-light" size={18} aria-hidden />
    </button>
  );
}
