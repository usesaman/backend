/** Turns the pages in content/docs into HTML. Runs only while the site is built. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import MarkdownIt from 'markdown-it';
import container from 'markdown-it-container';
import { createHighlighter } from 'shiki';
import { DOCS } from '../links';
import { ITEMS } from './nav';

const LANGS = ['sh', 'ini', 'js', 'json', 'nginx', 'nix', 'powershell', 'sql', 'yaml'];
const highlighter = createHighlighter({ themes: ['github-light', 'github-dark'], langs: LANGS });

export const source = (slug: string) => readFileSync(join(process.cwd(), 'content/docs', `${slug}.md`), 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');

/** The same ids as before (VitePress), so links to a part of a page keep working. */
const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036F\u0000-\u001f]/g, '')
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(\d)/, '_$1')
    .toLowerCase();

/** Links between pages are written as `/install#x` or `./install`; they live below /docs/. */
const link = (href: string) => {
  const m = href.match(/^(?:\.\/|\/)?([A-Za-z][\w-]*)\.md(#.*)?$|^(?:\.\/|\/)([A-Za-z][\w-]*)(#.*)?$/);
  return m ? `${DOCS}${m[1] ?? m[3]}/${m[2] ?? m[4] ?? ''}` : href;
};

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (text: string) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>`]+>/g, '')
    .replace(/[*`]|\b_|_\b/g, '')
    .replace(/-{3,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export type Heading = { level: number; id: string; text: string };

async function renderer() {
  const shiki = await highlighter;
  const md = new MarkdownIt({ html: true, linkify: true });
  // "DEVELOPMENT.md" is a file name, not an address: only links with http count.
  md.linkify.set({ fuzzyLink: false });

  const code = (info: string, content: string) => {
    const [, lang = '', title] = info.match(/^(\S*)\s*(?:\[(.*)\])?/) ?? [];
    const html = shiki.codeToHtml(content.replace(/\n$/, ''), {
      lang: shiki.getLoadedLanguages().includes(lang) ? lang : 'text',
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    });
    return `<div class="code"${title ? ` data-title="${escape(title)}"` : ''}><button type="button" class="code-copy">Copy</button>${html}</div>\n`;
  };
  md.renderer.rules.fence = (tokens, i) => code(tokens[i].info, tokens[i].content);

  for (const kind of ['info', 'tip', 'warning', 'details']) {
    const tag = kind === 'details' ? 'details' : 'div';
    md.use(container, kind, {
      render: (tokens: any[], i: number) => {
        if (tokens[i].nesting !== 1) return `</${tag}>\n`;
        const title = tokens[i].info.trim().slice(kind.length).trim() || kind[0].toUpperCase() + kind.slice(1);
        const head = kind === 'details' ? `<summary>${md.renderInline(title)}</summary>` : `<p class="box-title">${md.renderInline(title)}</p>`;
        return `<${tag} class="box box-${kind}">${head}\n`;
      },
    });
  }
  md.use(container, 'code-group', {
    render: (tokens: any[], i: number) => (tokens[i].nesting === 1 ? '<div class="code-group">\n' : '</div>\n'),
  });

  md.core.ruler.push('saman', (state) => {
    const t = state.tokens;
    const used = new Map<string, number>();
    for (let i = 0; i < t.length; i++) {
      if (t[i].type === 'heading_open') {
        const text = t[i + 1].children!.filter((c) => c.type === 'text' || c.type === 'code_inline').map((c) => c.content).join('');
        const base = slugify(text);
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        t[i].attrSet('id', n ? `${base}-${n}` : base);
        (state.env as { headings?: Heading[] }).headings?.push({ level: Number(t[i].tag[1]), id: t[i].attrGet('id') as string, text });
      }
      // A paragraph that begins with "Next:" ends a page with where to go next, and is drawn as a box.
      if (t[i].type === 'paragraph_open' && /^(\*\*)?Next( steps)?:?(\*\*)?:?\s/i.test(t[i + 1]?.content)) t[i].attrJoin('class', 'next-steps');
      for (const child of t[i].children ?? []) {
        if (child.type === 'link_open') child.attrSet('href', link(String(child.attrGet('href'))));
        if (child.type === 'html_inline') child.content = child.content.replace(/href="([^"]*)"/g, (_, href) => `href="${link(href)}"`);
      }
      if (t[i].type === 'html_block') t[i].content = t[i].content.replace(/href="([^"]*)"/g, (_, href) => `href="${link(href)}"`);
    }
    return true;
  });
  return md;
}

export type Part = { html: string } | { scene: string; caption: string } | { env: true };

/** A page as pieces: HTML, and in between the things that are React components. */
export async function render(slug: string) {
  const md = await renderer();
  const headings: Heading[] = [];
  const html = md.render(source(slug).replace(/<\/?ClientOnly>\r?\n?/g, ''), { headings });
  const parts: Part[] = [];
  const marker = /<Scene name="(\w+)">([\s\S]*?)<\/Scene>|<EnvGenerator \/>/g;
  let last = 0;
  for (const m of html.matchAll(marker)) {
    parts.push({ html: html.slice(last, m.index) });
    parts.push(m[1] ? { scene: m[1], caption: m[2] } : { env: true });
    last = m.index + m[0].length;
  }
  parts.push({ html: html.slice(last) });
  return { parts, headings };
}

/** The first paragraph of a page says what it is about. */
function summary(text: string) {
  const paragraph = text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .find((p) => /^[A-Za-z]/.test(p));
  const all = plain(paragraph ?? '');
  return all.length > 160 ? `${all.slice(0, 157).replace(/\s+\S*$/, '')}…` : all;
}

export function page(slug: string) {
  const text = source(slug);
  return { slug, title: plain(text.match(/^# (.+)$/m)?.[1] ?? slug), description: summary(text) };
}

export const allPages = () => ITEMS.map((i) => page(i.slug));

/** One entry for each part of each page. */
export function searchIndex() {
  return ITEMS.flatMap(({ slug }) => {
    const { title } = page(slug);
    let fence = false;
    const sections: { id: string; url: string; title: string; heading: string; text: string }[] = [];
    let heading = '';
    let url = `${DOCS}${slug}/`;
    let lines: string[] = [];
    const push = () => {
      const text = plain(lines.join(' ').replace(/:::\s*[\w-]*|\|/g, ' '));
      if (text || heading) sections.push({ id: `${url}:${sections.length}`, url, title, heading, text });
      lines = [];
    };
    for (const line of source(slug).split(/\r?\n/)) {
      if (/^\s*```/.test(line)) fence = !fence;
      const m = !fence && line.match(/^(#{1,4}) (.+)$/);
      if (!m) {
        lines.push(line);
        continue;
      }
      push();
      heading = m[1] === '#' ? '' : plain(m[2]);
      url = `${DOCS}${slug}/${m[1] === '#' ? '' : `#${slugify(m[2].replace(/`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'))}`}`;
    }
    push();
    return sections;
  });
}
