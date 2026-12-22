import { de } from './de';
import { en } from './en';

export const languages = ['en', 'de'] as const;
export type Language = (typeof languages)[number];

/** A text that depends on a count. Pass the count as `count`. */
export type Plural = { one: string; other: string };
type Dictionary = Record<string, string | Plural>;
export type TranslationKey = keyof typeof en;
/** Every language must provide exactly the keys of the English dictionary. */
export type Translations = { [K in TranslationKey]: (typeof en)[K] extends string ? string : Plural };
export type Params = Record<string, string | number>;
export type Translate = (key: TranslationKey, params?: Params) => string;

const dictionaries: Record<Language, Translations> = { en, de };

function translator(language: Language): Translate {
  const dictionary: Dictionary = dictionaries[language];
  return (key, params = {}) => {
    const entry = dictionary[key];
    const text = typeof entry === 'string' ? entry : params.count === 1 ? entry.one : entry.other;
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
  };
}

/** One stable function per language, so memoized components update when the language changes. */
export const translators: Record<Language, Translate> = { en: translator('en'), de: translator('de') };

/** Maps a locale such as "de-AT" to a supported language. English is the fallback. */
export function languageFromLocale(locale: string | undefined): Language {
  return locale?.toLowerCase().split(/[-_]/)[0] === 'de' ? 'de' : 'en';
}

export function isLanguage(value: unknown): value is Language {
  return languages.some((language) => language === value);
}

let current: Language = 'en';
const listeners = new Set<() => void>();

export function currentLanguage(): Language {
  return current;
}

export function setCurrentLanguage(language: Language): void {
  if (language === current) return;
  current = language;
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const collators = new Map<Language, Intl.Collator>();

/** For sorting by name. A lot faster than `localeCompare`, which sets up the language rules on every call. */
export function compareText(a: string, b: string, language: Language = current): number {
  let collator = collators.get(language);
  if (!collator) {
    collator = new Intl.Collator(language);
    collators.set(language, collator);
  }
  return collator.compare(a, b);
}

/** For code outside components. Components use `useI18n` so that they re-render on a change. */
export const t: Translate = (key, params) => translators[current](key, params);
