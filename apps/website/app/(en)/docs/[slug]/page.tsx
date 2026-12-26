import type { Metadata } from 'next';
import { EnvGenerator } from '../../../../components/docs/env-generator';
import { page, render } from '../../../../components/docs/markdown';
import { groupOf, ITEMS } from '../../../../components/docs/nav';
import { docsMetadata, docsJsonLd } from '../../../../components/docs/seo';
import { DocsShell } from '../../../../components/docs/shell';
import { Scene } from '../../../../components/film/scene';
import type { SceneName } from '../../../../components/film/player';
import { DOCS } from '../../../../components/links';

export const dynamicParams = false;
export const generateStaticParams = () => ITEMS.map(({ slug }) => ({ slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title, description, slug } = page((await params).slug);
  return docsMetadata(title, description, `${DOCS}${slug}/`);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const { title, description } = page(slug);
  const { parts, headings } = await render(slug);
  const at = ITEMS.findIndex((i) => i.slug === slug);
  const [previous, next] = [ITEMS[at - 1], ITEMS[at + 1]];
  const toc = headings.filter((h) => h.level === 2 || h.level === 3);
  return (
    <DocsShell
      slug={slug}
      toc={
        <aside className="toc">
          <p>On this page</p>
          <ul>
            {toc.map((h) => (
              <li key={h.id} className={`toc-${h.level}`}>
                <a href={`#${h.id}`}>{h.text}</a>
              </li>
            ))}
          </ul>
        </aside>
      }
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: docsJsonLd(title, description, `${DOCS}${slug}/`) }} />
      <p className="crumb">{groupOf(slug)!.text}</p>
      <article className="prose">
        {parts.map((part, i) =>
          'html' in part ? (
            <div key={i} dangerouslySetInnerHTML={{ __html: part.html }} />
          ) : 'env' in part ? (
            <EnvGenerator key={i} />
          ) : (
            <figure key={i}>
              <Scene lang="en" name={part.scene as SceneName} />
              <figcaption dangerouslySetInnerHTML={{ __html: part.caption }} />
            </figure>
          ),
        )}
      </article>
      <a className="edit" href={`https://github.com/usesaman/saman/edit/main/apps/website/content/docs/${slug}.md`}>
        Edit this page on GitHub
      </a>
      <nav className="pager" aria-label="Pages">
        {previous && (
          <a href={`${DOCS}${previous.slug}/`}>
            <span>Previous page</span>
            {previous.text}
          </a>
        )}
        {next && (
          <a href={`${DOCS}${next.slug}/`} className="pager-next">
            <span>Next page</span>
            {next.text}
          </a>
        )}
      </nav>
    </DocsShell>
  );
}
