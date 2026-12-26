// The path the site is served under (`/saman` on GitHub Pages, empty with a domain of its own).
const basePath = process.env.NEXT_BASE_PATH?.replace(/\/+$/, '') ?? '';

/** A static site: `nx run website:build` writes it to out/. */
export default {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  basePath: basePath || undefined,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  agentRules: false,
};
