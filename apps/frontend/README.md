# Saman web app

The web app of [Saman](https://github.com/usesaman): Next.js, React and HeroUI. The server is in
`apps/backend`, the documentation in [usesaman/docs](https://github.com/usesaman/docs).

Run everything from the repository root:

```bash
npm ci
npx nx run frontend:dev   # http://localhost:3000, expects the server on http://localhost:3001
npx nx run-many -t test lint typecheck -p frontend
```

The API client is generated from `apps/backend/openapi.json`. After an API change in the server, run
`npx nx run frontend:api` and commit both changes together.
