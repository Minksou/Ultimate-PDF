/*
 * Traductions de l'interface. Usage : tr('Texte français', 'English text').
 * La langue choisie est mémorisée sur l'appareil.
 */
export type Lang = 'fr' | 'en';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('lang');
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    /* stockage indisponible */
  }
  return navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

let current: Lang = initialLang();
document.documentElement.lang = current;

export const getLang = () => current;

export function setLang(lang: Lang) {
  current = lang;
  document.documentElement.lang = lang;
  try {
    localStorage.setItem('lang', lang);
  } catch {
    /* stockage indisponible */
  }
}

export const tr = (fr: string, en: string) => (current === 'en' ? en : fr);

/** Accord simple : tr pluriel selon n. */
export const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);
