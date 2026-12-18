import { INTL_TAG, type Locale } from './config';

const EMPTY = '—';

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatNumberFor(locale: Locale, value: number | null | undefined, options?: Intl.NumberFormatOptions): string {
  return value === null || value === undefined || Number.isNaN(value) ? EMPTY : value.toLocaleString(INTL_TAG[locale], options);
}

export function formatPercentFor(locale: Locale, ratio: number | null | undefined, fractionDigits = 1): string {
  return formatNumberFor(locale, ratio, { style: 'percent', maximumFractionDigits: fractionDigits });
}

const DATE_OPTS: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
const TIME_OPTS: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };

/** Date + time in the viewer's time zone, e.g. `18/12/2026 14:05` (vi) or `12/18/2026, 14:05` (en). Unparsable strings are returned as-is. */
export function formatDateTimeFor(locale: Locale, value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return EMPTY;
  const date = toDate(value);
  if (!date) return String(value);
  const tag = INTL_TAG[locale];
  return `${date.toLocaleDateString(tag, DATE_OPTS)}${locale === 'en' ? ', ' : ' '}${date.toLocaleTimeString(tag, TIME_OPTS)}`;
}

export function formatDateFor(locale: Locale, value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return EMPTY;
  const date = toDate(value);
  return date ? date.toLocaleDateString(INTL_TAG[locale], DATE_OPTS) : String(value);
}

export function formatTimeFor(locale: Locale, value: string | number | Date | null | undefined, withSeconds = false): string {
  const date = toDate(value);
  if (!date) return value === null || value === undefined || value === '' ? EMPTY : String(value);
  return date.toLocaleTimeString(INTL_TAG[locale], { ...TIME_OPTS, ...(withSeconds ? { second: '2-digit' } : {}) });
}
