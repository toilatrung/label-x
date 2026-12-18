/** Định dạng hiển thị dùng chung (số, thời gian, mã, revision) theo ngôn ngữ đang chọn. */
import { currentLocale, translateFor, type Locale } from '@/lib/i18n';
import { formatDateTimeFor, formatNumberFor } from '@/lib/i18n/formatters';

/** Số có dấu phân cách hàng nghìn theo locale; giá trị rỗng là `—`. */
export function formatCount(value: number | null | undefined, locale: Locale = currentLocale()): string {
  return formatNumberFor(locale, value);
}

/** ISO 8601 → ngày giờ theo locale và giờ máy người xem; giá trị rỗng là `—`, không phải ngày thì giữ nguyên. */
export function formatDateTime(value: string | null | undefined, locale: Locale = currentLocale()): string {
  return formatDateTimeFor(locale, value);
}

/** Revision hiển thị 6 ký tự đầu (bỏ tiền tố thuật toán như `sha256:`); bản đầy đủ đặt ở `title`. */
export function shortRevision(hash: string | null | undefined): string {
  if (!hash) return '—';
  return hash.replace(/^[a-z0-9-]+:/i, '').slice(0, 6);
}

/** Mã Snapshot đệm 3 chữ số: 14 → `SNP-014`. */
export function snapshotCode(id: number): string {
  return `SNP-${String(id).padStart(3, '0')}`;
}

/** "just now", "5 minutes ago", "2 hours ago"; quá 1 ngày thì ghi ngày giờ. */
export function formatRelativeTime(at: number, now: number, locale: Locale = currentLocale()): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return translateFor(locale, 'common.time.justNow');
  if (minutes < 60) return translateFor(locale, 'common.time.minutesAgo', { n: minutes });
  if (minutes < 24 * 60) return translateFor(locale, 'common.time.hoursAgo', { n: Math.floor(minutes / 60) });
  return formatDateTime(new Date(at).toISOString(), locale);
}
