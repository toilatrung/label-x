import { DEFAULT_LOCALE, INTL_TAG, resolveLocale, type Locale } from './config';
import { en, vi, type MessageKey } from './messages';

export type Params = Record<string, string | number | null | undefined>;
export type TFunction = (key: MessageKey, params?: Params) => string;
/** Plural-aware: looks up `<key>.one` / `<key>.other` (Vietnamese only needs `.other`; `.one` falls back to it). */
export type TnFunction = (key: string, count: number, params?: Params) => string;

const DICTIONARIES: Record<Locale, Record<string, string>> = { vi, en };

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

export function translateFor(locale: Locale, key: string, params?: Params): string {
  const template = DICTIONARIES[locale][key] ?? DICTIONARIES[DEFAULT_LOCALE][key] ?? key;
  return interpolate(template, params);
}

export function pluralFor(locale: Locale, key: string, count: number, params?: Params): string {
  const category = new Intl.PluralRules(INTL_TAG[locale]).select(count);
  const dict = DICTIONARIES[locale];
  const full = dict[`${key}.${category}`] !== undefined ? `${key}.${category}` : `${key}.other`;
  return translateFor(locale, full, { count, ...params });
}

/** Locale of the running document. On the server and in tests without `lang` this is the default (Vietnamese). */
export function currentLocale(): Locale {
  if (typeof document === 'undefined') return DEFAULT_LOCALE;
  return resolveLocale(document.documentElement.lang);
}

/**
 * Non-hook translation for client-only code paths (API error handling, event handlers in libs).
 * Never call it while rendering on the server, and never cache its result in a module-level constant.
 */
export function translate(key: MessageKey, params?: Params): string {
  return translateFor(currentLocale(), key, params);
}

export function makeT(locale: Locale): TFunction {
  return (key, params) => translateFor(locale, key, params);
}

export function makeTn(locale: Locale): TnFunction {
  return (key, count, params) => pluralFor(locale, key, count, params);
}
