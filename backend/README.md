# Jolly Web App backend

Express 5 + MongoDB (Mongoose) API for Jolly Web App. Setup and dev workflows are in the
[root README](../README.md); architecture and conventions are in [`CLAUDE.md`](../CLAUDE.md).

```bash
npm ci
cp .env.example .env     # needs MongoDB from docker-compose.dev.yml
npm run dev              # API on http://localhost:3501, restarts on file changes
npm start                # same, without watching (reads the environment, not .env)
npm test                 # Vitest + Supertest against an in-memory MongoDB
npm run lint
```

Environment variables: `MONGODB_URI`, `SESSION_SECRET` and `NODE_ENV` are required. `TRUST_PROXY`
is needed behind a reverse proxy, and `TEST_MONGODB_URI` makes the tests use an existing MongoDB.

Routes are mounted in `routes/index.js` at `/users`, `/api/lobbies` and `/api/games`, plus
`GET /health`. `api/openapi.yaml` is the original API description the server was generated from;
the code is now maintained by hand.
