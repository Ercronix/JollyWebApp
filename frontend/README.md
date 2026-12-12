# Jolly Web App frontend

React 19 + TypeScript + Vite client for Jolly Web App, using TanStack Router and TanStack Query.
Setup is in the [root README](../README.md); architecture and conventions are in
[`CLAUDE.md`](../CLAUDE.md).

```bash
npm ci
npm run dev          # http://localhost:5173
npm test             # unit tests (Vitest + jsdom + Testing Library)
npm run lint
npm run typecheck
npm run build
npm run storybook    # http://localhost:6006
```

The API base URL is `VITE_API_BASE_URL` if set, otherwise `http://localhost:3501` when the page is
served from `localhost`, and the production API on any other hostname.
