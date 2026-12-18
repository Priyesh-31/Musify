# Deploying Musify

Use one public HTTPS origin for the frontend and `/api`. The API uses secure cookies in production; an HTTP-only public deployment cannot support production sign-in.

## Release procedure

1. Run the [CI checks](../../.github/workflows/ci.yml).
2. Back up the target database and review the [migration procedure](../backend/README.md#existing-database).
3. Set server-only `DATABASE_URL`, `NODE_ENV=production`, `FRONTEND_ORIGIN=https://your-domain.example`, `PORT=4000`, and an appropriate `DB_POOL_SIZE`.
4. Run `npm run prisma:deploy` once from the backend release environment, then start the API.
5. Serve the frontend production build and forward `/api/*` to the API.
6. Verify `/ready`, then registration, reload/sign-in, playlist sync, sign-out, export and account deletion through the public HTTPS origin.

Use a secret manager for credentials. Do not ship `.env` files in images or place database/session secrets in frontend variables.

## Existing Vercel and Railway deployment

The [repository-root Vercel configuration](../../vercel.json) and [frontend-root configuration](../vercel.json) support either project root. Both build the frontend with a same-origin API URL, proxy `/api`, `/health` and `/ready` to the existing Railway domain, and serve application routes such as `/lyrics` through the SPA entry point. If Railway assigns a new domain, update both configurations before redeploying.

In Railway, use `musify/backend` as the service root, Node 22.12 or newer, the existing database credentials, `NODE_ENV=production`, and `FRONTEND_ORIGIN` set to the canonical Vercel/custom website origin. Run the migration release job before starting the API and use `/ready` as the health check. A successful Vercel build alone does not verify the Railway service or database.

## Container build targets

From the repository root:

```sh
docker build -t musify-web ./musify
docker build --target migrate -t musify-migrate ./musify/backend
docker build --target runtime -t musify-api ./musify/backend
```

Run the migration image as a single release job with the database environment. Run the API image as service **api** on a private network; the [Nginx frontend config](nginx.conf) forwards requests to `api:4000`. Expose the frontend through your platform's HTTPS ingress. PostgreSQL, Redis and port 4000 should remain private.

The provided Nginx config sets the API client address to its immediate peer. With an additional ingress/load balancer, configure Nginx's real-IP module to trust **only that ingress** and consume its sanitized client-IP header, then use `TRUST_PROXY_HOPS=1` for the Nginx-to-API hop. Otherwise rate limits group clients by the ingress IP. Do not trust arbitrary forwarded headers from the internet.

The frontend build uses an empty API origin, so it can be promoted across environments without embedding internal URLs. The runtime API image runs as the Node user. Migration tooling lives in a separate image target.

Docker images have not been built in the current Windows environment; validate them on your container host before rollout.

## Scaling

- Serve static hashed assets from a CDN; keep the HTML entry point uncached.
- API replicas are stateless: sessions are in PostgreSQL. Configure shared `REDIS_URL` for rate limiting and upstream response caching before scaling beyond one instance.
- Maintain a single migration job per release. Database row locks protect playlist ordering across processes; retry requests are idempotent.
- Use a PostgreSQL connection pooler where appropriate. Multiply `DB_POOL_SIZE` by replica count and leave capacity for migrations/administration.
- Redis is an operational dependency when enabled: readiness fails and API requests fail cleanly if it is unavailable. In-memory mode is intended for one instance.
- Monitor upstream iTunes latency/quotas, database pool waits, pending sync failures, event-table growth and 429/5xx responses.
- AAC-incompatible browsers use FFmpeg on the API to receive MP3 previews. This path is capped at two conversions per replica, ten-second download/conversion timeouts, eight MB inputs, and a 24 MB one-minute memory cache. Monitor conversion capacity separately from database load; install backend dependencies on the target platform to obtain its FFmpeg binary.
- Establish retention for expired sessions, old listening events and unused track metadata. Account deletion cascades owned records.
- Use a staging load test with realistic read/write traffic before setting replica counts, queue limits or traffic claims. No measured production concurrency/throughput guarantee is provided.

## External product dependencies

Full-song streaming and offline downloads need licensed audio sources. Email verification/recovery needs an email provider; OAuth needs client credentials and redirect domains. Third-party playlist imports need provider agreements/API access. These are separate integrations, not enabled by deploying this repository. The lyrics integration uses LRCLIB without an API key, with attribution, caching and upstream rate-limit handling; availability depends on its catalogue.
