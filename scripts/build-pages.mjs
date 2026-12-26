// Builds the GitHub Pages site into dist/pages: the website with the docs at its root, and the demo (the
// web app in demo mode, as static files) below demo/ and demo/de/. Needs `nx run frontend:orval` first.
//
//   PAGES_BASE  the path the site is served under (`/saman/` for a project site, `/` with a domain)
//   SITE_URL    the public origin, for the links search engines read
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const base = (process.env.PAGES_BASE ?? '/saman/').replace(/\/+$/, '');
const demo = `${base}/demo`;
const out = join(root, 'dist/pages');
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const build = (app, env) =>
  execFileSync(process.execPath, [next, 'build'], {
    cwd: join(root, 'apps', app),
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });

rmSync(out, { recursive: true, force: true });
build('website', { NEXT_BASE_PATH: base, SITE_URL: process.env.SITE_URL ?? '' });
cpSync(join(root, 'apps/website/out'), out, { recursive: true });

for (const lang of ['en', 'de']) {
  const sub = lang === 'en' ? '' : `/${lang}`;
  const dist = `dist/demo-${lang}`;
  build('frontend', {
    STATIC_EXPORT: '1',
    DEMO_MODE: 'true',
    STATIC_LOCALE: lang,
    NEXT_BASE_PATH: demo + sub,
    NEXT_PUBLIC_DEMO_ROOT: demo,
    NEXT_DIST_DIR: dist,
  });
  const built = join(root, 'apps/frontend', dist);
  // The host serves the site's own 404 page for missing demo addresses too.
  rmSync(join(built, '404.html'), { force: true });
  cpSync(built, join(out, 'demo', sub), { recursive: true });
}

// A demo address that was not built (something made in the demo) goes to the start of the demo in
// that language, which says so.
const missing = `<script>(function () {
  var root = ${JSON.stringify(`${demo}/`)};
  var path = location.pathname;
  if (path.indexOf(root) !== 0 || /[?&]missing=/.test(location.search)) return;
  var start = path.indexOf(root + 'de/') === 0 ? root + 'de/' : root;
  if (path !== start) location.replace(start + '?missing=' + encodeURIComponent(path.slice(start.length)));
})();</script>`;
const notFound = join(out, '404.html');
writeFileSync(notFound, readFileSync(notFound, 'utf8').replace('<head>', `<head>${missing}`));

// No Jekyll: folders that start with `_` (Next's `_next`) must be served as they are.
writeFileSync(join(out, '.nojekyll'), '');
