import type { MetadataRoute } from 'next';
import { allPages } from '../components/docs/markdown';
import { DOCS } from '../components/links';
import { PATHS, SITE_URL } from '../components/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  if (!SITE_URL) return [];
  const languages = { en: SITE_URL + PATHS.en, de: SITE_URL + PATHS.de };
  const docs = ['', ...allPages().map((p) => `${p.slug}/`)].map((page) => ({ url: SITE_URL + DOCS + page }));
  return [...Object.values(languages).map((url) => ({ url, alternates: { languages } })), ...docs];
}
