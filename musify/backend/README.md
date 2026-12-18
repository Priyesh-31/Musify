# Musify API

Express 4, TypeScript, Prisma 5 and PostgreSQL. Requires Node.js 22.12+.

## Setup

Copy [.env.example](.env.example) to `.env`, configure PostgreSQL, then:

```sh
npm ci
npm run prisma:generate
npm run prisma:deploy
npm run dev
```

Use migrations for deployed databases. `prisma:push` is for disposable development only.

## Existing database

A database created by the original application may have tables but no Prisma migration history. Back it up first. Inspect without changing data:

```sh
node scripts/migrate.mjs --inspect
```

For a database that matches the original schema, explicitly baseline it and apply the additive upgrades:

```sh
node scripts/migrate.mjs --baseline-existing
```

The script refuses to baseline a schema that does not have the expected original tables/columns. It never resets the database. Review the [migrations](prisma/migrations) before deployment; run them as one release job before starting new API replicas.

Old device-ID users are retained in the database, but device IDs no longer authorize access. The UI can explicitly copy locally cached guest data into a new account. Do not auto-claim legacy cloud accounts from a device ID, since possession of that ID does not prove ownership. Any recovery of legacy server-only data needs an independently verified administrative process.

## Authentication and API

Register/login sets an opaque 7-day session cookie, HTTP-only and SameSite=Lax, with Secure enabled in production. Only SHA-256 token hashes are stored; passwords use scrypt with unique salts. Production requires an HTTPS `FRONTEND_ORIGIN`.

All write requests require `X-Musify-Request: 1`; browser origins are checked. Authenticated library requests can include `X-Musify-Account` to ensure a queued request belongs to the active cookie account. All resources are scoped to the authenticated user; device IDs are not accepted as credentials.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /health, /ready | Process liveness; database/schema/Redis readiness |
| POST | /api/auth/register, /api/auth/login | Account creation/session |
| GET | /api/auth/me | Current account |
| POST | /api/auth/logout | Invalidate session |
| GET | /api/auth/export | Account data, paginated |
| DELETE | /api/auth/account | Delete account; password required |
| GET | /api/search?q=... | Search; country, explicit and limit options |
| GET | /api/lyrics?title=...&artist=...&album=...&duration=... | Matched LRCLIB lyrics or `lyrics: null`; duration is the full song length in seconds |
| GET | /api/audio/preview?url=... | Convert an allowlisted Apple AAC preview to MP3 for browsers without AAC support; supports byte ranges |
| GET | /api/search/charts?genre=... | Keyword discovery, not official rankings |
| GET | /api/recommendations | Suggestions based on liked seed |
| GET | /api/library | Paginated likes and recent-play events |
| GET | /api/library/liked-ids | Cursor-paginated favourite membership |
| POST / DELETE | /api/library/likes, /api/library/likes/:trackId | Like/unlike |
| POST | /api/library/recents | Idempotent event UUID + playedAt + track |
| GET / POST | /api/playlists | List/create |
| GET / PATCH / DELETE | /api/playlists/:id | Read/edit/delete owned playlist |
| POST / DELETE | /api/playlists/:id/tracks, /api/playlists/:id/tracks/:trackId | Add/remove |
| PUT | /api/playlists/:id/order | Complete ordered public trackIds |

General pagination uses `limit` (1–100) and `offset` (0–100000), returning `nextOffset`. Reordering accepts up to 5000 IDs and requires the complete playlist membership.

Search is bounded to two upstream attempts with a six-second timeout each. Results are cached for five minutes with a bounded in-memory fallback, or shared Redis when configured. Search results are not written to PostgreSQL. Saved metadata is account-scoped.

Lyrics use the [LRCLIB v1 API](https://lrclib.net/docs.txt) with the Musify project identifier and no API key. Lookups check title/artist/duration, try an album-independent search when needed, deduplicate concurrent identical requests, and cache matches and misses for five minutes. Provider requests run sequentially per process with a 250 ms gap, a bounded waiting list, five-second network timeouts and a 2 MB response limit. Rate-limit responses honor `Retry-After`; errors stay distinct from missing lyrics and are not cached as misses. Clients should request lyrics only for the visible/current song. Large deployments need to coordinate provider request budgets across replicas and may register with LRCLIB for higher limits.

## Operations

- `DB_POOL_SIZE` defaults to five connections per process. Budget pools across replicas against database limits.
- `REDIS_URL` enables shared cache and rate limits. Without it, limits/cache are per process: use a single instance.
- `TRUST_PROXY_HOPS` defaults to zero. Set it to your actual trusted reverse-proxy chain; clients must not bypass that chain.
- Requests produce JSON logs with generated request IDs, status and duration. Passwords, cookies and database URLs are not logged.
- SIGINT/SIGTERM stop accepting requests, then close Prisma/Redis with a ten-second shutdown deadline.
- Back up PostgreSQL, monitor error rates/latency and connection usage, and periodically prune expired sessions and unreferenced metadata according to a documented retention policy.
- Retention jobs, full load testing, password recovery and verification mail are not included. See the [deployment guide](../deploy/README.md).

## Tests

`npm test` runs the provider/validation tests. Set `TEST_DATABASE_URL` to an isolated database whose name ends in `_test` to also run the PostgreSQL suite. The suite creates unique accounts and cleans up its data; never use a production database.
