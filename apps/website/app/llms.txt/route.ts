import { content } from '../../components/content';
import { BASE, DEMO, DOCS, GITHUB } from '../../components/links';
import { SITE_URL } from '../../components/seo';

import { allPages } from '../../components/docs/markdown';

export const dynamic = 'force-static';

/** A plain summary for AI assistants (https://llmstxt.org), made from the texts of the page. */
export function GET() {
  const t = content.en;
  const pages = allPages();
  const docs = (SITE_URL ?? '') + DOCS;
  const list = (items: string[][]) => items.map(([name, text]) => `- ${name}: ${text}`).join('\n');
  const body = `# Saman

> ${t.description}

## What it does

${t.film.chapters.map((c) => `### ${c.title}\n\n${c.text}\n\n${c.facts.map((f) => `- ${f}`).join('\n')}`).join('\n\n')}

## ${t.more.title}

${list(t.more.items)}

## ${t.facts.title}

${list(t.facts.rows)}

## ${t.ownTitle}

${list(t.own)}

## ${t.faqTitle}

${t.faq.map(([q, a]) => `- ${q} ${a}`).join('\n')}

## Documentation pages

${pages.map((p) => `- [${p.title}](${docs}${p.slug}/): ${p.description}`).join('\n')}

## Links

- [Documentation](${docs}): for users, administrators and developers
- [All documentation as one text](${SITE_URL ?? ''}${BASE}/llms-full.txt)
- [Installation](${docs}install/)
- [Live demo](${SITE_URL ?? ''}${DEMO})
- [Source code](${GITHUB})
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
