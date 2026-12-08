import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../lib/i18n';

// Drapeaux en SVG : les emojis drapeaux ne s'affichent pas sous Windows
function FlagFR() {
  return (
    <svg viewBox="0 0 3 2" width="24" height="16" aria-hidden="true">
      <rect width="1" height="2" fill="#0055a4" />
      <rect x="1" width="1" height="2" fill="#fff" />
      <rect x="2" width="1" height="2" fill="#ef4135" />
    </svg>
  );
}

function FlagUK() {
  return (
    <svg viewBox="0 0 60 30" width="24" height="16" aria-hidden="true" preserveAspectRatio="none">
      <clipPath id="uk-clip">
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#uk-clip)" stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}

const LANGS: { code: Lang; label: string; Flag: () => React.JSX.Element }[] = [
  { code: 'fr', label: 'Français', Flag: FlagFR },
  { code: 'en', label: 'English', Flag: FlagUK },
];

export function LangSwitcher({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = LANGS.find((l) => l.code === lang)!;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div className="lang" ref={ref}>
      <button
        type="button"
        className="lang-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        title={lang === 'en' ? 'Language' : 'Langue'}
        onClick={() => setOpen((o) => !o)}
      >
        <current.Flag />
        <span className="lang-caret">▾</span>
      </button>
      {open && (
        <ul className="lang-menu" role="listbox">
          {LANGS.map(({ code, label, Flag }) => (
            <li key={code}>
              <button
                type="button"
                role="option"
                aria-selected={code === lang}
                className={code === lang ? 'active' : ''}
                onClick={() => {
                  onChange(code);
                  setOpen(false);
                }}
              >
                <Flag /> {label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
