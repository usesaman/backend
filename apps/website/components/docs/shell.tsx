import '../../app/docs.css';
import { DEMO, DOCS, GITHUB, BASE, REPO } from '../links';
import { ThemeToggle } from '../theme';
import { content } from '../content';
import { CodeTools, Search, Spy } from './client';
import { GROUPS, groupOf, MAIN, type Item } from './nav';

/** The most used pages at once, everything else in closed groups; the group being read is open. */
function Sidebar({ slug }: { slug?: string }) {
  const open = slug ? groupOf(slug) : undefined;
  const list = (items: Item[]) => (
    <ul>
      {items.map((i) => (
        <li key={i.slug}>
          <a href={`${DOCS}${i.slug}/`} aria-current={i.slug === slug ? 'page' : undefined}>
            {i.text}
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <nav aria-label="Documentation">
      <a href={DOCS} className="side-top" aria-current={slug ? undefined : 'page'}>
        Start
      </a>
      <div className="side-main">{list(MAIN.items)}</div>
      <p className="side-more">More</p>
      {GROUPS.map((g) => (
        <details key={g.text} open={g === open}>
          <summary>{g.text}</summary>
          {list(g.items)}
        </details>
      ))}
    </nav>
  );
}

/** The frame of every docs page: search at the top, all topics on the left, the text, and what is on the page. */
export function DocsShell({ slug, toc, children }: { slug?: string; toc?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <header className="docs-bar">
        <a href={`${BASE}/`} className="brand">
          <img src={`${BASE}/icon.svg`} alt="" width={32} height={32} />
          Saman
        </a>
        <a href={DOCS} className="docs-label">
          Docs
        </a>
        <Search />
        <nav>
          <a href={`${BASE}/`}>Website</a>
          <a href={DEMO} target="_blank" rel="noopener">Live demo</a>
          <a href={GITHUB}>GitHub</a>
          <a href={`${REPO}/releases`}>Changelog</a>
        </nav>
        <ThemeToggle label={content.en.theme} />
      </header>
      <div className="docs">
        <aside className="side">
          <Sidebar slug={slug} />
        </aside>
        <details className="side-mobile">
          <summary>Menu</summary>
          <Sidebar slug={slug} />
        </details>
        <main>{children}</main>
        {toc}
      </div>
      <CodeTools />
      <Spy />
    </>
  );
}
