/*
 * Takes static copies of the deployed app (its demo, with made-up data) for the scroll film: for every scene the page
 * before and after a real action, with the app's own markup and CSS. Scripts are removed. Elements the film acts on
 * are marked with data-sc. Run again after a release of the app:  npm run capture
 * Needs Chrome installed.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const APP = 'https://usesaman.github.io/saman/demo/';
const OUT = new URL('../public/scenes/', import.meta.url);
const ISSUES = 'software/projects/ACME';
const styles = new Map();

const id = (p, testid) => p.locator(`[data-testid="${testid}"]`).first();
const mark = (locator, name, text) =>
  locator.evaluate((el, [name, text]) => {
    el.setAttribute('data-sc', name);
    if (text) el.setAttribute('data-text', text);
  }, [name, text]);
const drag = async (p, from, to) => {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await p.mouse.move(a.x + a.width / 2 + ((b.x - a.x) * i) / 12, a.y + a.height / 2 + ((b.y + Math.min(b.height / 2, 120) - a.y) * i) / 12);
    await p.waitForTimeout(60);
  }
  await p.mouse.up();
};
const scrollIntoMiddle = (locator) => locator.evaluate((el) => el.scrollIntoView({ block: 'center' }));

/** Per scene: the address, what to prepare and mark before the action, and the action itself. */
const SCENES = {
  board: {
    path: `${ISSUES}/boards/platform/`,
    before: async (p) => {
      await mark(id(p, 'card-Mention teammates in comments'), 'from');
      await mark(id(p, 'column-handle-Done').locator('..'), 'to');
    },
    act: (p) => drag(p, id(p, 'card-Mention teammates in comments'), id(p, 'column-handle-Done').locator('..')),
  },
  query: {
    path: `${ISSUES}/issues/`,
    text: 'status WAS "In progress" AND assignee = currentUser()',
    before: async (p, text) => {
      await mark(id(p, 'query-editor-input'), 'type', text);
      await mark(id(p, 'query-editor-submit'), 'click');
    },
    act: async (p, text) => {
      await id(p, 'query-editor-input').fill(text);
      await p.keyboard.press('Escape');
      await id(p, 'query-editor-submit').click();
    },
  },
  desk: {
    path: `${ISSUES}/issues/ACME-28/`,
    text: { en: 'Fixed. Please reconnect and tell us if it drops again.', de: 'Behoben. Bitte neu verbinden und melde dich, falls es wieder abbricht.' },
    before: async (p, text) => {
      await id(p, 'add-comment').click();
      await id(p, 'comment-kind-reply').click();
      const box = id(p, 'comment-editor').locator('[contenteditable=true]').first();
      await box.waitFor();
      await scrollIntoMiddle(box);
      await mark(box, 'type', text);
      await mark(id(p, 'add-comment').getByRole('button', { name: /^(Save|Speichern|Send|Senden|Reply|Antworten|Comment|Kommentieren)/ }).last(), 'click');
    },
    act: async (p, text) => {
      await p.locator('[data-sc=type]').click();
      await p.keyboard.type(text);
      await p.locator('[data-sc=click]').click();
    },
  },
  ops: {
    path: `${ISSUES}/operations/alerts/`,
    before: (p) => mark(id(p, 'ack-1'), 'click'),
    act: (p) => id(p, 'ack-1').click(),
  },
  wiki: {
    path: 'wiki/spaces/ENG/pages/00000000-0000-4000-8000-000000009102/Release+process/',
    text: { en: 'Tell support before you start a rollback.', de: 'Vor einem Rollback dem Support Bescheid geben.' },
    before: async (p, text) => {
      await id(p, 'wiki-edit').click();
      const editor = p.locator('.slate-editor[contenteditable=true]');
      await editor.waitFor();
      const line = editor.locator('[data-slate-node="element"]').filter({ hasText: /\w/ }).last();
      await line.click();
      await p.keyboard.press('End');
      await p.keyboard.press('Enter');
      // The line the cursor is in is the one that gets written.
      await p.evaluate((text) => {
        const node = window.getSelection().anchorNode;
        const line = (node.nodeType === 1 ? node : node.parentElement).closest('[data-slate-node="element"]');
        line.scrollIntoView({ block: 'center' });
        line.setAttribute('data-sc', 'type');
        line.setAttribute('data-text', text);
      }, text);
    },
    act: (p, text) => p.keyboard.type(text),
  },
  assets: {
    path: 'assets/schemas/IT/',
    before: (p) => mark(id(p, 'object-IT-4'), 'click'),
    act: async (p) => {
      await id(p, 'object-IT-4').locator('a').first().or(id(p, 'object-IT-4')).first().click();
    },
  },
  issue: {
    path: `${ISSUES}/issues/ACME-4/`,
    before: (p) => mark(id(p, 'status-button'), 'click'),
    act: async (p) => {
      await id(p, 'status-button').click();
      await p.getByRole('menuitem', { name: 'Done' }).or(p.getByRole('option', { name: 'Done' })).or(p.getByRole('menuitemradio', { name: 'Done' })).first().click();
    },
  },
  backlog: {
    path: `${ISSUES}/boards/platform/backlog/`,
    before: async (p) => {
      await scrollIntoMiddle(id(p, 'sprint-Sprint 3'));
      await mark(id(p, 'row-Time tracking per issue'), 'from');
      await mark(id(p, 'rows-Sprint 2'), 'to');
    },
    act: (p) => drag(p, id(p, 'row-Time tracking per issue'), id(p, 'rows-Sprint 2')),
  },
  portal: {
    path: 'servicedesk/requests/ACME-28/',
    text: { en: 'It works again since noon. Thank you!', de: 'Seit Mittag geht es wieder. Danke!' },
    before: async (p, text) => {
      const box = p.locator('main textarea').last();
      await scrollIntoMiddle(box);
      await mark(box, 'type', text);
      await mark(p.locator('main form button[type=submit], main button:right-of(textarea), main textarea ~ * button').last(), 'click');
    },
    act: async (p, text) => {
      await p.locator('main textarea').last().fill(text);
      await p.locator('[data-sc=click]').click();
    },
  },
};

/** The page as it is now, without scripts and without the demo's banner. */
async function snapshot(p) {
  await p.mouse.move(0, 0);
  await p.waitForTimeout(900);
  const { html, sheets } = await p.evaluate(async () => {
    // Uploaded pictures are blob: addresses, which end with the page.
    for (const img of document.querySelectorAll('img[src^="blob:"]')) {
      const blob = await (await fetch(img.src)).blob();
      img.src = await new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsDataURL(blob);
      });
    }
    for (const el of document.querySelectorAll('*')) if (el.scrollTop > 0) el.setAttribute('data-scroll', el.scrollTop);
    for (const el of document.querySelectorAll('input, textarea')) {
      if (el.type === 'checkbox' || el.type === 'radio') el.toggleAttribute('checked', el.checked);
      else if (el.tagName === 'TEXTAREA') el.textContent = el.value;
      else el.setAttribute('value', el.value);
    }
    const sheets = [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href);
    // Styles added at run time live only in the CSSOM.
    const runtime = [...document.querySelectorAll('style')].map((s) => {
      try {
        return [...s.sheet.cssRules].map((r) => r.cssText).join('\n');
      } catch {
        return s.textContent;
      }
    });
    const copy = document.documentElement.cloneNode(true);
    copy.querySelectorAll('script, noscript, style, link, meta:not([charset]):not([name=viewport]), title, [data-testid="demo-banner"], next-route-announcer').forEach((el) => el.remove());
    copy.removeAttribute('style');
    copy.removeAttribute('data-theme');
    copy.classList.remove('light', 'dark');
    copy.querySelectorAll('a[href]').forEach((a) => a.removeAttribute('href'));
    copy.querySelectorAll('img[src^="/"]').forEach((img) => img.setAttribute('src', new URL(img.getAttribute('src'), location.href).href));
    const head = copy.querySelector('head');
    head.insertAdjacentHTML('beforeend', `<meta name="robots" content="noindex"><meta name="darkreader-lock"><style>${runtime.join('\n').replace(/<\//g, '<\\/')}</style>`);
    return { html: copy.outerHTML, sheets };
  });
  let out = html;
  // Pictures of the app become part of the page, so the copy asks no other server for anything.
  for (const url of new Set(out.match(/https:\/\/usesaman\.github\.io\/[^"')\s]+/g))) {
    const res = await fetch(url.replaceAll('&amp;', '&'));
    if (res.ok) out = out.replaceAll(url, `data:${res.headers.get('content-type')};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`);
  }
  const links = sheets.map((url) => {
    const name = url.split('/').pop().split('?')[0];
    styles.set(name, url);
    return `<link rel="stylesheet" href="../app/${name}">`;
  });
  return `<!doctype html>\n${out.replace('</head>', `${links.join('')}</head>`)}`;
}

const only = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
if (!only.length) await rm(OUT, { recursive: true, force: true });
await mkdir(new URL('app/', OUT), { recursive: true });
for (const lang of ['en', 'de']) {
  await mkdir(new URL(`${lang}/`, OUT), { recursive: true });
  for (const [name, scene] of Object.entries(SCENES)) {
    if (only.length && !only.includes(name)) continue;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', locale: lang });
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    try {
      await p.goto(APP + (lang === 'de' ? 'de/' : '') + scene.path);
      await p.locator('main').first().waitFor();
      await p.waitForTimeout(2000);
      const text = typeof scene.text === 'object' ? scene.text[lang] : scene.text;
      await scene.before(p, text);
      await writeFile(new URL(`${lang}/${name}-a.html`, OUT), await snapshot(p));
      await scene.act(p, text);
      await p.waitForTimeout(1500);
      await writeFile(new URL(`${lang}/${name}-b.html`, OUT), await snapshot(p));
      // To look through what was taken: SHOTS=<folder> npm run capture
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}-${lang}.png` });
      console.log('ok', lang, name);
    } catch (error) {
      console.log('FAILED', lang, name, error.message.split('\n').slice(0, 4).join(' / '));
    }
    await context.close();
  }
}
for (const [name, url] of styles) {
  let css = await (await fetch(url)).text();
  // Fonts and pictures the stylesheet points to come along.
  for (const [, ref] of css.matchAll(/url\(["']?(?!data:|#)([^)"']+)["']?\)/g)) {
    const res = await fetch(new URL(ref, url));
    if (!res.ok) continue;
    const file = new URL(ref, url).pathname.split('/').pop();
    await writeFile(new URL(`app/${file}`, OUT), Buffer.from(await res.arrayBuffer()));
    css = css.replaceAll(ref, file);
  }
  await writeFile(new URL(`app/${name}`, OUT), css);
}
await browser.close();
