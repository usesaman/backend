import { allPages, source } from '../../components/docs/markdown';
import { DOCS } from '../../components/links';
import { SITE_URL } from '../../components/seo';

export const dynamic = 'force-static';

/** Every page of the documentation in one file, for AI assistants. */
export function GET() {
  const body = allPages()
    .map((p) => `<!-- ${SITE_URL ?? ''}${DOCS}${p.slug}/ -->\n\n${source(p.slug)}`)
    .join('\n\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
