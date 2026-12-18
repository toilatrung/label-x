'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_STORAGE_KEY, type Locale } from './config';
import { makeT, makeTn, type TFunction, type TnFunction } from './translate';
import { formatDateFor, formatDateTimeFor, formatNumberFor, formatPercentFor, formatTimeFor } from './formatters';

export interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TFunction;
  tn: TnFunction;
  formatNumber: (value: number | null | undefined, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (ratio: number | null | undefined, fractionDigits?: number) => string;
  formatDateTime: (value: string | number | Date | null | undefined) => string;
  formatDate: (value: string | number | Date | null | undefined) => string;
  formatTime: (value: string | number | Date | null | undefined, withSeconds?: boolean) => string;
}

function build(locale: Locale, setLocale: (locale: Locale) => void): I18nValue {
  return {
    locale, setLocale, t: makeT(locale), tn: makeTn(locale),
    formatNumber: (v, o) => formatNumberFor(locale, v, o),
    formatPercent: (v, d) => formatPercentFor(locale, v, d),
    formatDateTime: v => formatDateTimeFor(locale, v),
    formatDate: v => formatDateFor(locale, v),
    formatTime: (v, s) => formatTimeFor(locale, v, s),
  };
}

// Without a provider (unit tests, isolated renders) the app behaves as Vietnamese, the default language.
const I18nContext = createContext<I18nValue>(build(DEFAULT_LOCALE, () => {}));

export function I18nProvider({ locale: initial, children }: { locale: Locale; children: ReactNode }) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initial);
  const [seenInitial, setSeenInitial] = useState<Locale>(initial);
  if (seenInitial !== initial) { setSeenInitial(initial); setLocaleState(initial); } // server value changed (after refresh)
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
    try { localStorage.setItem(LOCALE_STORAGE_KEY, next); } catch { /* storage unavailable */ }
    document.documentElement.lang = next;
    setLocaleState(next);
    router.refresh(); // re-render server parts (document title, lang attribute)
  }, [router]);

  const value = useMemo(() => build(locale, setLocale), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

/** Shorthand when only `t` is needed. */
export function useT(): TFunction {
  return useContext(I18nContext).t;
}
