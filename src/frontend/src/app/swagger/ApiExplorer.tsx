'use client';

import React from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/ui/BrandMark';
import { useI18n, translateFor, type MessageKey, type Locale } from '@/lib/i18n';
import { API_ENDPOINTS, API_NAVIGATION, type ApiConnection, type ApiEndpoint } from '@/lib/api-explorer/catalog';
import styles from './swagger.module.css';

type StatusFilter = 'all' | ApiConnection;

const STATUS_LABEL: Record<ApiConnection, MessageKey> = {
  backend: 'swagger.status.backend',
  mock: 'swagger.status.mock',
};

const ORIGIN_LABEL: Record<'openapi' | 'design', MessageKey> = { openapi: 'swagger.origin.openapi', design: 'swagger.origin.design' };

/** Operation summary in the active language; falls back to the authored summary for unknown operations. */
function summaryOf(locale: Locale, endpoint: ApiEndpoint): string {
  const key = `swagger.op.${endpoint.id}`;
  const text = translateFor(locale, key);
  return text === key ? endpoint.summary : text;
}

function EndpointCard({ endpoint }: { endpoint: ApiEndpoint }) {
  const { t, locale } = useI18n();
  const [copied, setCopied] = React.useState(false);
  const [exampleIndex, setExampleIndex] = React.useState(0);
  const examples = endpoint.responseExamples;
  const selectedExample = examples?.[exampleIndex];
  const payload = JSON.stringify(selectedExample?.response ?? endpoint.response, null, 2);
  const responseStatus = selectedExample?.responseStatus ?? endpoint.responseStatus;

  async function copyPayload() {
    await navigator.clipboard.writeText(payload);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return <article className={styles.endpoint} id={endpoint.id}>
    <div className={styles.endpointHead}>
      <span className={`${styles.method} ${styles[`method${endpoint.method}`]}`}>{endpoint.method}</span>
      <code className={styles.path}>{endpoint.path}</code>
      <span className={`${styles.status} ${styles.connected}`}>
        <span aria-hidden="true" />{t(STATUS_LABEL[endpoint.connection])}
      </span>
    </div>
    <div className={styles.endpointBody}>
      <div>
        <p className={styles.summary}>{summaryOf(locale, endpoint)}</p>
        <p className={styles.operation}>{t('swagger.operationId')} <code>{endpoint.id}</code>
          <span className={styles.origin}>{t(ORIGIN_LABEL[endpoint.origin ?? 'openapi'])}</span></p>
      </div>
      <div className={styles.response}>
        <div className={styles.responseHead}>
          <div><span>{t('swagger.response')}</span><strong>{responseStatus}</strong>
            {examples && examples.length > 1 && <select value={exampleIndex}
              aria-label={t('swagger.selectResponseAria', { id: endpoint.id })}
              onChange={event => setExampleIndex(Number(event.target.value))}>
              {examples.map((example, index) => <option value={index} key={example.label}>{example.label}</option>)}
            </select>}
          </div>
          <button type="button" onClick={() => void copyPayload()} aria-label={t('swagger.copyAria', { id: endpoint.id })}>
            {copied ? t('swagger.copied') : t('swagger.copy')}
          </button>
        </div>
        <pre><code>{payload}</code></pre>
      </div>
    </div>
  </article>;
}
export function ApiExplorer() {
  const { t, locale } = useI18n();
  const [query, setQuery] = React.useState('');
  const [status, setStatus] = React.useState<StatusFilter>('all');
  const connectedCount = API_ENDPOINTS.filter(endpoint => endpoint.connection === 'backend').length;
  const productCount = API_ENDPOINTS.length - connectedCount;
  const normalizedQuery = query.trim().toLocaleLowerCase(locale);
  const filtered = API_ENDPOINTS.filter(endpoint => {
    const matchesStatus = status === 'all' || endpoint.connection === status;
    const haystack = `${endpoint.method} ${endpoint.path} ${endpoint.group} ${endpoint.section ?? ''} ${summaryOf(locale, endpoint)} ${endpoint.summary} ${endpoint.id}`.toLocaleLowerCase(locale);
    return matchesStatus && (!normalizedQuery || haystack.includes(normalizedQuery));
  });
  const groups = API_NAVIGATION.map(group => ({
    ...group,
    sections: group.sections.map(currentSection => ({
      ...currentSection,
      endpoints: filtered.filter(endpoint => endpoint.group === group.label && endpoint.section === currentSection.label),
    })).filter(currentSection => currentSection.endpoints.length > 0),
  })).filter(group => group.sections.length > 0);

  return <main className={styles.shell}>
    <header className={styles.topbar}>
      <Link href="/" className={styles.brand} aria-label={t('swagger.backBrandAria')}><BrandMark /></Link>
      <div className={styles.product}><span>{t('swagger.product')}</span><strong>{t('swagger.title')}</strong></div>
      <a className={styles.schemaLink} href="/api/schema/" target="_blank" rel="noreferrer">{t('swagger.schemaLink')} <span aria-hidden="true">↗</span></a>
    </header>

    <section className={styles.hero}>
      <div>
        <p className={styles.eyebrow}>{t('swagger.eyebrow')}</p>
        <h1>{t('swagger.title')}</h1>
        <p className={styles.intro}>{t('swagger.intro')}</p>
      </div>
      <div className={styles.metrics} aria-label={t('swagger.metrics.aria')}>
        <div><strong>{API_ENDPOINTS.length}</strong><span>{t('swagger.metrics.operations')}</span></div>
        <div><strong className={styles.good}>{connectedCount}</strong><span>{t('swagger.status.backend')}</span></div>
        <div><strong className={styles.good}>{productCount}</strong><span>{t('swagger.status.mock')}</span></div>
      </div>
    </section>

    <section className={styles.controls} aria-label={t('swagger.filters.aria')}>
      <label className={styles.search}>
        <span className={styles.srOnly}>{t('swagger.search.label')}</span>
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('swagger.search.placeholder')} />
        {query && <button type="button" onClick={() => setQuery('')} aria-label={t('swagger.search.clearAria')}>×</button>}
      </label>
      <div className={styles.filters} role="group" aria-label={t('swagger.filter.group.aria')}>
        {([
          ['all', t('swagger.filter.all', { count: API_ENDPOINTS.length })],
          ['backend', t('swagger.filter.backend', { count: connectedCount })],
          ['mock', t('swagger.filter.mock', { count: productCount })],
        ] as const).map(([value, label]) => <button key={value} type="button" className={status === value ? styles.activeFilter : ''}
          aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>)}
      </div>
      <span className={styles.resultCount}>{t('swagger.results', { count: filtered.length })}</span>
    </section>

    <div className={styles.content}>
      <aside className={styles.sidebar} aria-label={t('swagger.sidebar.aria')}>
        <p>{t('swagger.sidebar.title')}</p>
        {groups.map(group => <div className={styles.sidebarGroup} key={group.key}>
          <a href={`#group-${group.key}`}>
            <span>{group.label}</span><b>{group.sections.reduce((total, currentSection) => total + currentSection.endpoints.length, 0)}</b>
          </a>
          {group.sections.length > 1 && <div className={styles.sidebarSections}>
            {group.sections.map(currentSection => <a key={currentSection.key} href={`#section-${group.key}-${currentSection.key}`}>
              <span>{currentSection.label}</span><b>{currentSection.endpoints.length}</b>
            </a>)}
          </div>}
        </div>)}
      </aside>

      <section className={styles.catalog} aria-live="polite">
        {groups.map(group => <section className={styles.group} key={group.key} id={`group-${group.key}`}>
          <div className={styles.groupTitle}><h2>{group.label}</h2><span>{t('swagger.operations', { count: group.sections.reduce((total, currentSection) => total + currentSection.endpoints.length, 0) })}</span></div>
          {group.sections.map(currentSection => <section className={styles.section} key={currentSection.key} id={`section-${group.key}-${currentSection.key}`}>
            {group.sections.length > 1 && <div className={styles.sectionTitle}><h3>{currentSection.label}</h3><span>{t('swagger.operations', { count: currentSection.endpoints.length })}</span></div>}
            <div className={styles.endpointList}>{currentSection.endpoints
              .map(endpoint => <EndpointCard endpoint={endpoint} key={endpoint.id} />)}</div>
          </section>)}
        </section>)}
        {!filtered.length && <div className={styles.empty}><strong>{t('swagger.empty.title')}</strong><span>{t('swagger.empty.hint')}</span></div>}
      </section>
    </div>

    <footer className={styles.footer}>
      <span>{t('swagger.footer.text')}</span>
      <a href="#top" onClick={event => { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('swagger.footer.top')}</a>
    </footer>
  </main>;
}
