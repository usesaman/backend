# Saman website

The website of Saman: the information page in English (`/`) and German (`/de/`), and the documentation (`/docs/`,
English). Next.js (static export) with HeroUI. The **pages** workflow publishes it to GitHub Pages together with the
demo (`/demo/`).

Run everything from the repository root:

```sh
npm ci
npx nx run website:dev         # http://localhost:3000
npx nx run frontend:orval && node scripts/build-pages.mjs   # the whole Pages site in dist/pages
```

Texts are in `components/content.ts`, the page in `components/site.tsx`. The documentation is in `content/docs/*.md`;
a new page also gets an entry in `components/docs/nav.ts`, which makes the sidebar. There are no screenshots: the
previews play in static copies of the app (`public/scenes/`), moved by `components/film/player.ts` as you scroll. After
a release of the app, `npx nx run website:capture` takes the copies again (needs Chrome).

Plain links and addresses need `BASE` from `components/links.ts`: Next only puts the base path in front of its own files.
