import type { Metadata } from 'next';
import { translateFor } from '@/lib/i18n/translate';
import { getServerLocale } from '@/lib/i18n/server';
import { ApiExplorer } from './ApiExplorer';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return {
    title: translateFor(locale, 'swagger.meta.title'),
    description: translateFor(locale, 'swagger.meta.description'),
  };
}

export default function SwaggerPage() {
  return <ApiExplorer />;
}
