import type { Metadata, Viewport } from 'next';
import { content, type Lang } from './content';
import { BASE, REPO, GITHUB } from './links';

/** The public origin, such as https://example.com, without the base path. Without it there are no absolute links for search engines. */
export const SITE_URL = process.env.SITE_URL?.replace(/\/+$/, '') || undefined;

export const PATHS: Record<Lang, string> = { en: `${BASE}/`, de: `${BASE}/de/` };

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0e13' },
  ],
};

export function metadataFor(lang: Lang): Metadata {
  const t = content[lang];
  return {
    title: t.title,
    description: t.description,
    icons: {
      icon: [
        { url: `${BASE}/favicon.ico`, sizes: '32x32' },
        { url: `${BASE}/icon.svg`, type: 'image/svg+xml' },
      ],
      apple: `${BASE}/apple-touch-icon.png`,
    },
    manifest: `${BASE}/site.webmanifest`,
    ...(SITE_URL && {
      metadataBase: new URL(SITE_URL),
      alternates: { canonical: PATHS[lang], languages: { en: PATHS.en, de: PATHS.de, 'x-default': PATHS.en } },
    }),
    openGraph: {
      type: 'website',
      siteName: 'Saman',
      title: t.title,
      description: t.description,
      locale: lang === 'de' ? 'de_DE' : 'en_US',
      ...(SITE_URL && { url: PATHS[lang], images: [{ url: `${BASE}/social.png`, width: 1440, height: 560 }] }),
    },
    twitter: { card: 'summary_large_image' },
  };
}

/** What the page is about, in the form search engines read. */
export function jsonLd(lang: Lang) {
  const t = content[lang];
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: 'Saman',
        description: t.description,
        inLanguage: lang,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Linux, macOS, Windows',
        license: `${REPO}/blob/main/LICENSE`,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
        featureList: [...t.film.chapters.map((c) => c.name), ...t.more.items.map(([name]) => name)],
        sameAs: [GITHUB],
        ...(SITE_URL && { url: SITE_URL + PATHS[lang] }),
      },
      {
        '@type': 'FAQPage',
        inLanguage: lang,
        mainEntity: t.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
    ],
  }).replace(/</g, '\\u003c');
}
