'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import { fallbackErrorMessage } from '@/lib/api/errors';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { useT } from '@/lib/i18n';
import styles from './login.module.css';

export default function LoginPage() {
  const { login, isAuthenticated, isLoading, authError } = useAuth();
  const router = useRouter();
  const t = useT();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (isAuthenticated) {
      router.push('/');
    }
  }, [isAuthenticated, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const result = await login({ username, password });
    if (!result.success) {
      setError(result.error || fallbackErrorMessage());
      setLoading(false);
    }
  };

  return (
    <main className={styles['lx-login']}>
      <header className={styles['lx-login__brand']}><BrandLogo /></header>
      <LanguageSwitcher className={styles['lx-login__lang']} />

      <h1 className={styles['lx-login__headline']}>
        <span>{t('auth.login.headline1')}</span>
        <span>{t('auth.login.headline2')}</span>
        <span>{t('auth.login.headline3')}</span>
      </h1>

      <section className={styles['lx-login__panel']} aria-labelledby="login-title">
        <h2 id="login-title" className={styles['lx-login__title']}>{t('auth.login.title')}</h2>

        <form onSubmit={handleSubmit} className={styles['lx-login__form']} aria-busy={loading || isLoading}>
          <div className="lx-field">
            <label htmlFor="username" className={styles['lx-login__label']}>
              {t('auth.login.username')}
            </label>
            <input
              id="username"
              name="username"
              type="text"
              className={`lx-input ${styles['lx-login__input']}`}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t('auth.login.username')}
              autoComplete="username"
              required
            />
          </div>

          <div className="lx-field">
            <label htmlFor="password" className={styles['lx-login__label']}>
              {t('auth.login.password')}
            </label>
            <input
              id="password"
              name="password"
              type="password"
              className={`lx-input ${styles['lx-login__input']}`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('auth.login.password')}
              autoComplete="current-password"
              required
            />
          </div>

          {(error || authError) && (
            <div role="alert" className={`lx-callout ${styles['lx-login__error']}`}>
              {error || authError}
            </div>
          )}

          <button
            type="submit"
            className={`lx-btn lx-btn--primary ${styles['lx-login__submit']}`}
            disabled={loading || isLoading}
          >
            {loading ? t('auth.login.submitting') : t('auth.login.submit')}
          </button>
        </form>

      </section>
    </main>
  );
}
