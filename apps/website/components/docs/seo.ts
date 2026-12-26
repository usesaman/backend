import type { Metadata } from 'next';
import { SITE_URL } from '../seo';

/** Every docs page has its own address, or search engines would take them all for the home page. */
export function docsMetadata(title: string, description: string, path: string): Metadata {
  const full = `${title} | Saman documentation`;
  return {
    title: full,
    description,
    alternates: SITE_URL ? { canonical: path } : {},
    openGraph: { type: 'article', siteName: 'Saman documentation', title: full, description, ...(SITE_URL && { url: path, images: [{ url: '/social.png', width: 1440, height: 560 }] }) },
  };
}

export const docsJsonLd = (headline: string, description: string, path: string) =>
  JSON.stringify({ '@context': 'https://schema.org', '@type': 'TechArticle', headline, description, inLanguage: 'en', ...(SITE_URL && { url: SITE_URL + path }) }).replace(/</g, '\\u003c');
