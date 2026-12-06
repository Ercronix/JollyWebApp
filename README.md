# Jolly Web App

Jolly Web App is a multiplayer score tracker with lobbies, live game updates and game history.

```
.
├── frontend/                # React 19 + TypeScript + Vite client
├── backend/                 # Node.js + Express 5 + MongoDB API
├── docker-compose.dev.yml   # local development: backend + MongoDB + mongo-express
├── docker-compose.yml       # production: full stack plus daily backups
└── docs/deployment.md       # how main is deployed
```

`frontend/` and `backend/` are separate npm projects, each with its own `package.json`. Run npm
commands from inside the directory you're working in.

**Read [`CLAUDE.md`](CLAUDE.md) before changing code.** It describes the architecture, the
conventions and the test-driven workflow this project follows.

## Prerequisites

- Node.js 24 (see [`.nvmrc`](.nvmrc); with nvm run `nvm use`). CI uses the same version.
- Docker with Docker Compose v2, for MongoDB.

## Getting started

```bash
cp .env.example .env              # credentials for the dev MongoDB; the defaults are fine locally
(cd backend && npm ci)
(cd frontend && npm ci)
```

Then pick one of the two workflows below. Either way, open http://localhost:5173 (use `localhost`,
not `127.0.0.1`: on any other hostname the frontend talks to the production API).

### Option A: backend on your machine (recommended for backend work)

Only MongoDB runs in Docker, and the backend restarts on every file change.

```bash
docker compose -f docker-compose.dev.yml up -d mongodb mongo-express
cp backend/.env.example backend/.env
cd backend && npm run dev         # API on http://localhost:3501
cd frontend && npm run dev        # in a second terminal
```

### Option B: backend in Docker

```bash
docker compose -f docker-compose.dev.yml up --build
cd frontend && npm run dev
```

The container doesn't pick up code changes: run `up --build` again after editing backend code.

### Dev services

| Service       | URL                        | Notes                                                         |
| ------------- | -------------------------- | ------------------------------------------------------------- |
| Frontend      | http://localhost:5173      | Vite dev server                                               |
| Backend API   | http://localhost:3501      | `GET /health` reports the database status                     |
| MongoDB       | `localhost:27017`          | user/password from `.env`, `authSource=admin`                 |
| mongo-express | http://localhost:8081      | MongoDB web UI, login `MONGO_EXPRESS_USERNAME`/`PASSWORD`     |

All dev ports are bound to `127.0.0.1`. The dev stack uses its own Compose project
(`jollywebapp-dev`), so its containers and data volumes never mix with the production stack.
Stop it with `docker compose -f docker-compose.dev.yml down` (add `-v` to wipe the dev database).

## Tests and checks

Run these before opening a pull request; CI runs the same on every PR.

```bash
cd backend && npm run lint && npm test
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
```

Backend tests start an in-memory MongoDB, so nothing needs to be running (the first run downloads a
MongoDB binary). More commands, such as running a single test or Storybook, are in
[`CLAUDE.md`](CLAUDE.md).

## Production

`docker compose up -d --build` runs the frontend (port 3500), backend (3501), MongoDB, mongo-express
and a daily backup job. Pushes to `main` are deployed automatically; see
[`docs/deployment.md`](docs/deployment.md). Use strong, unique values in the production `.env`.
