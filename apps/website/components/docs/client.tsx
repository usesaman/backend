'use client';

import { BASE } from '../links';
import MiniSearch from 'minisearch';
import { Search as SearchIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type Hit = { url: string; title: string; heading: string; text: string };

/** Copy buttons and tabs of the code blocks, which are part of the built HTML. */
export function CodeTools() {
  useEffect(() => {
    for (const group of document.querySelectorAll('.code-group')) {
      if (group.querySelector('.code-tabs')) continue;
      const blocks = [...group.querySelectorAll<HTMLElement>('.code')];
      const tabs = document.createElement('div');
      tabs.className = 'code-tabs';
      const show = (n: number) => {
        blocks.forEach((b, i) => (b.hidden = i !== n));
        [...tabs.children].forEach((t, i) => t.setAttribute('aria-pressed', String(i === n)));
      };
      blocks.forEach((b, i) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.textContent = b.dataset.title ?? `${i + 1}`;
        tab.onclick = () => show(i);
        tabs.append(tab);
      });
      group.prepend(tabs);
      show(0);
    }
    const copy = async (e: MouseEvent) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('.code-copy');
      if (!button) return;
      await navigator.clipboard.writeText(button.parentElement!.querySelector('pre')!.textContent ?? '');
      button.textContent = 'Copied';
      setTimeout(() => (button.textContent = 'Copy'), 1800);
    };
    document.addEventListener('click', copy);
    return () => document.removeEventListener('click', copy);
  }, []);
  return null;
}

/** Search over all pages, in the browser. The index is loaded when the search is first opened. */
export function Search() {
  const dialog = useRef<HTMLDialogElement>(null);
  const index = useRef<MiniSearch<Hit>>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [loaded, setLoaded] = useState(false);

  async function open() {
    if (dialog.current!.open) return;
    dialog.current!.showModal();
    if (index.current) return;
    const entries = await (await fetch(`${BASE}/docs-search.json`)).json();
    const search = new MiniSearch<Hit>({
      fields: ['title', 'heading', 'text'],
      storeFields: ['url', 'title', 'heading', 'text'],
      searchOptions: { prefix: true, fuzzy: 0.15, combineWith: 'AND', boost: { heading: 3, title: 2 } },
    });
    search.addAll(entries);
    index.current = search;
    setLoaded(true);
  }

  useEffect(() => {
    setHits(query.trim() && index.current ? (index.current.search(query).slice(0, 8) as unknown as Hit[]) : []);
  }, [query, loaded]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        open();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  return (
    <>
      <button type="button" className="search-open" onClick={open} aria-label="Search the documentation">
        <SearchIcon size={16} aria-hidden />
        <span>Search</span>
        <kbd>Ctrl K</kbd>
      </button>
      <dialog ref={dialog} className="search" aria-label="Search the documentation" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <div>
          <input type="search" placeholder="Search the documentation" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <ul>
            {hits.map((h) => (
              <li key={h.url}>
                <a href={h.url} onClick={() => dialog.current!.close()}>
                  <strong>{h.heading || h.title}</strong>
                  {h.heading && <em>{h.title}</em>}
                  <span>{h.text.slice(0, 120)}</span>
                </a>
              </li>
            ))}
          </ul>
          {loaded && query.trim() && !hits.length && <p>Nothing found. Try another word.</p>}
        </div>
      </dialog>
    </>
  );
}

/** Marks the part being read in "On this page", and brings the current page into view in the sidebar. */
export function Spy() {
  useEffect(() => {
    const side = document.querySelector<HTMLElement>('.side');
    const current = side?.querySelector<HTMLElement>('[aria-current="page"]');
    if (side && current) side.scrollTop = current.offsetTop - side.clientHeight / 2;

    const links = [...document.querySelectorAll<HTMLAnchorElement>('.toc a')];
    const mark = () => {
      let at = links[0];
      for (const a of links) if (document.getElementById(a.hash.slice(1))!.getBoundingClientRect().top < 140) at = a;
      links.forEach((a) => a.classList.toggle('on', a === at));
    };
    mark();
    addEventListener('scroll', mark, { passive: true });
    return () => removeEventListener('scroll', mark);
  }, []);
  return null;
}
