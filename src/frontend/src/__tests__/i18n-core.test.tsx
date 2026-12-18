import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi as viMessages } from '@/lib/i18n/messages';
import { translateFor, pluralFor } from '@/lib/i18n/translate';
import { formatNumberFor, formatDateTimeFor } from '@/lib/i18n/formatters';
import { I18nProvider, useI18n } from '@/lib/i18n/I18nProvider';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { apiErrorMessage } from '@/lib/api/errors';
import { vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function Probe() {
  const { t, locale } = useI18n();
  return <p data-testid="probe">{locale}:{t('common.language.label')}</p>;
}

describe('i18n core', () => {
  it('interpolates params and falls back to the key', () => {
    expect(translateFor('en', 'common.time.minutesAgo', { n: 5 })).toBe('5 min ago');
    expect(translateFor('vi', 'common.time.minutesAgo', { n: 5 })).toBe('5 phút trước');
    expect(translateFor('en', 'missing.key')).toBe('missing.key');
  });

  it('formats numbers and dates per locale', () => {
    expect(formatNumberFor('en', 1234567)).toBe('1,234,567');
    expect(formatNumberFor('vi', 1234567)).toBe('1.234.567');
    expect(formatDateTimeFor('en', new Date(2026, 11, 18, 14, 5))).toBe('12/18/2026, 14:05');
    expect(formatDateTimeFor('vi', new Date(2026, 11, 18, 14, 5))).toBe('18/12/2026 14:05');
  });

  it('exposes plural helper without throwing for unknown keys', () => {
    expect(pluralFor('en', 'nope', 1)).toBe('nope.other');
  });

  it('maps backend error codes to the active language and keeps code-less backend messages', () => {
    document.documentElement.lang = 'en';
    expect(apiErrorMessage(403, 'FORBIDDEN')).toBe('You do not have permission to perform this action.');
    document.documentElement.lang = 'vi';
    expect(apiErrorMessage(403, 'FORBIDDEN')).toBe(viMessages['errors.code.FORBIDDEN']);
    expect(apiErrorMessage(400, undefined, undefined, undefined, 'Custom backend text')).toBe('Custom backend text');
    document.documentElement.lang = '';
  });

  it('switches language at runtime, persisting cookie and storage', () => {
    document.cookie = 'lx-locale=; Max-Age=0; path=/';
    render(<I18nProvider locale="vi"><LanguageSwitcher /><Probe /></I18nProvider>);
    expect(screen.getByTestId('probe').textContent).toBe('vi:Ngôn ngữ');
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByTestId('probe').textContent).toBe('en:Language');
    expect(document.documentElement.lang).toBe('en');
    expect(document.cookie).toContain('lx-locale=en');
    expect(localStorage.getItem('lx-locale')).toBe('en');
    document.documentElement.lang = '';
  });
});
