export const GITHUB = 'https://github.com/usesaman';
export const REPO = `${GITHUB}/saman`;
/** Next puts this in front of its own files only; plain links and addresses built here need it too. */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export const DOCS = `${BASE}/docs/`;
/** The demo is published beside the site (scripts/build-pages.mjs). */
export const DEMO = `${BASE}/demo/`;
