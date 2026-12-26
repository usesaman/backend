# Saman frontend

The web app of [Saman](https://github.com/usesaman): Next.js, React and HeroUI.
The server is in [usesaman/backend](https://github.com/usesaman/backend), the documentation in
[usesaman/docs](https://github.com/usesaman/docs).

```bash
npm ci
npm run dev          # http://localhost:3000, expects the backend on http://localhost:3001
npm test && npm run lint && npm run typecheck
```

The API client is generated from `openapi.json`. After an API change in the backend:
`npm run update-openapi -- main`.

A release here and in the backend carries the same version number.
