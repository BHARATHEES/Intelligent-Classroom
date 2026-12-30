import { useEffect, useState } from 'react';
import { api } from './api.js';
import { prefs, savePrefs } from './prefs.js';

const NEXT = { light: 'dim', dim: 'dark', dark: 'light' };
const NAMES = { light: 'Bright', dim: 'Dim', dark: 'Dark' };

function Icon({ theme }) {
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', 'aria-hidden': true };
  if (theme === 'light') return (<svg {...common} className="sun"><circle cx="12" cy="12" r="4" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" /></svg>);
  if (theme === 'dim') return <svg {...common}><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18z" /></svg>;
  return <svg {...common}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>;
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(prefs().theme ?? 'light');
  useEffect(() => {
    const sync = () => setTheme(prefs().theme ?? 'light');
    addEventListener('prefs', sync);
    return () => removeEventListener('prefs', sync);
  }, []);
  const change = () => {
    const next = NEXT[theme];
    savePrefs({ ...prefs(), theme: next });
    api('/settings', 'PATCH', { theme: next }).catch(() => {});
  };
  const label = `Theme: ${NAMES[theme]}. Switch to ${NAMES[NEXT[theme]]}`;
  return <button type="button" className="theme-toggle" onClick={change} title={label} aria-label={label}><Icon theme={theme} /></button>;
}
