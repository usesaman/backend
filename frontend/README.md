# Saman web app

The web app of [Saman](https://github.com/usesaman): Next.js, React and HeroUI.
The server is at the root of this repository, the documentation in
[usesaman/docs](https://github.com/usesaman/docs).

```bash
npm ci
npm run dev          # http://localhost:3000, expects the server on http://localhost:3001
npm test && npm run lint && npm run typecheck
```

The API client is generated from `../openapi.json`. After an API change in the server, run
`cargo run -q -- openapi > openapi.json` at the root and commit both changes together.
