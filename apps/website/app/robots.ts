import type { MetadataRoute } from 'next';
import { BASE } from '../components/links';
import { SITE_URL } from '../components/seo';

export const dynamic = 'force-static';

/** Everyone may read the site, search engines and AI crawlers alike. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/' }, ...(SITE_URL && { sitemap: `${SITE_URL}${BASE}/sitemap.xml` }) };
}
