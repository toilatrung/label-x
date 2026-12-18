'use client';

import { useI18n, LOCALES, type Locale } from '@/lib/i18n';

const SHORT: Record<Locale, string> = { vi: 'VI', en: 'EN' };

/** Language switch (Vietnamese / English). Choice persists in a cookie + localStorage. */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className={`lx-segment lx-lang ${className}`.trim()} role="group" aria-label={t('common.language.label')}>
      {LOCALES.map(code => (
        <button key={code} type="button" lang={code} aria-pressed={locale === code}
          title={t(code === 'vi' ? 'common.language.vi' : 'common.language.en')}
          onClick={() => locale !== code && setLocale(code)}>{SHORT[code]}</button>
      ))}
    </div>
  );
}
