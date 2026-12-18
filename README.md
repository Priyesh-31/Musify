# Musify

A React and Express music discovery app with iTunes previews, account-based libraries, editable playlists and a persistent player.

The application lives in [musify](musify). Commands below work from **this repository root**. See the [application guide](musify/README.md) for features and verification, and the [deployment guide](musify/deploy/README.md) for hosting.

## Local setup

Requires Node.js **22.12+**, npm and PostgreSQL. Redis is optional for one local API instance.

1. Run `npm run setup`.
2. Copy [musify/backend/.env.example](musify/backend/.env.example) to `musify/backend/.env`, and set `DATABASE_URL` to your PostgreSQL database.
3. Optionally copy [musify/.env.example](musify/.env.example) to `musify/.env`. An empty `VITE_API_BASE_URL` uses Vite's API proxy.
4. Run `npm run db:migrate`.
5. Run `npm run dev` to start **both** the frontend and API. Open http://127.0.0.1:5174/ and leave that terminal running. For separate processes, use `npm run frontend:dev` and `npm run backend:dev`.

The API defaults to port 4000. `/health` checks the process; `/ready` checks the database/schema and Redis when configured.

**Existing databases:** if the original schema was created using `prisma db push`, read the [migration instructions](musify/backend/README.md#existing-database) before running migrations. Do not reset a database containing user data.

## Quality checks

```sh
npm run lint
npm run build
npm test
```

For PostgreSQL integration and browser tests, use a **separate database whose name ends in `_test`**. Never point test configuration at production.

PowerShell example:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://USER:PASSWORD@localhost:5432/musify_test'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run db:migrate
npm run build
npm test
cd musify
npx playwright install chromium
cd ..
npm run test:e2e
```

The [CI workflow](.github/workflows/ci.yml) provisions PostgreSQL and runs lint, both builds, unit/API/browser tests and dependency audits.

## Product scope

Musify plays provider-supplied **previews**, not a licensed full-song catalogue. Guest data stays on the current browser; signed-in accounts sync to PostgreSQL. Search can fall back to iTunes when the API is unavailable, but account writes remain queued locally until they can be confirmed.

Email/password accounts, playlists, queue controls, responsive navigation, local sync recovery and lyrics from LRCLIB are implemented. Lyrics follow the current track; previews display readable lyrics without claiming accurate synchronization. OAuth, email verification/password recovery, collaborative rooms, offline audio and external playlist imports require additional work and/or service credentials. See the [application guide](musify/README.md#remaining-product-work).
