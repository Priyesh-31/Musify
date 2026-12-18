# Musify

React 18, TypeScript, Zustand and Vite frontend; Express, Prisma and PostgreSQL backend. Start from the [repository setup guide](../README.md).

## What works

- Search with cancellation, stale-response protection, visible failures and retry.
- Mood, artist, genre and regional discovery; release filtering uses the current year and actual provider release dates. Discovery lists are keyword results, not official live charts.
- Personalized recommendations seeded from liked music, with the seed explained in the UI.
- Email/password registration and sign-in with scrypt password hashes and HTTP-only session cookies.
- Guest libraries saved in the browser; explicit import of guest likes and playlists after signing in.
- Account-separated likes, repeat-play events and playlists with bounded API pagination.
- Playlist creation, rename, description, HTTPS cover image, deletion, add/remove tracks, drag/drop or keyboard reordering, loading and empty states.
- Durable ordered sync intents, clear local/synced/pending status, bounded exponential retries, reconnect refresh and manual recovery through Activity.
- A persistent queue drawer with drag/drop and keyboard controls; previous/next, shuffle, repeat off/all/one, volume, mute, seek and sleep timer.
- Browser Back/Forward follows page visits without interrupting playback. Search text, genres, collections, playlist links and scroll positions survive navigation; reloading keeps the current page.
- The bottom player shows the selected song and playback status on every page. Its More controls panel provides volume, playback, playlist actions and sleep settings at every screen size.
- A Lyrics button opens song-matched text from [LRCLIB](https://lrclib.net/docs.txt), updates on track changes, and distinguishes loading, unavailable, instrumental and provider-error states. Full recordings with matching durations support timed highlighting, follow mode and click-to-seek; iTunes previews show readable text because their start offset is unknown.
- Audio loading/errors and browser-autoplay feedback; refresh restores the queue without starting playback.
- Responsive navigation/player, keyboard controls, visible focus, larger text and high-contrast preferences.
- Account data export and password-confirmed account deletion.

## Development

```sh
npm ci
npm run dev
npm run lint
npm run build
npm test
```

The backend uses its own package and lockfile. Prefer the root `npm run setup` and `npm run build` commands to install/build both packages. `npm run dev` starts both services; `npm run frontend:dev` runs only Vite. Restart the combined command after changing backend code.

Browsers that support AAC play Apple previews directly. Embedded browsers without AAC support use the API's MP3 conversion endpoint. The backend includes [FFmpeg](https://ffmpeg.org/ffmpeg-codecs.html#libmp3lame) via a platform-specific binary installed with its dependencies. The converter accepts only Apple preview URLs, blocks redirects/network protocols in FFmpeg, bounds conversion time/concurrency/memory, and supports byte-range seeking. It does not provide full-length songs. Keep the API running for this compatibility path.

Frontend environment variables are **build-time public configuration**. Never put secrets in `VITE_*` variables. Empty `VITE_API_BASE_URL` uses same-origin `/api`; Vite proxies development requests to localhost:4000. Production hosting must route `/api` to the backend. If accessing development through 127.0.0.1, a configured localhost API is normalized to the same hostname so cookies work.

## Persistence behavior

A change and its pending request are stored together before the UI reports it saved locally. Signed-in changes are replayed in order, with a session/account check on each write. Successful writes are removed only after the server confirms them. Network failures retain the queue; validation/authentication failures appear in Activity.

Like and playlist operations are idempotent. Recent-play events use stable UUIDs, so retrying a request does not create duplicate events. Repeated plays receive different event IDs. Playlist position changes use a transaction and a parent-row lock to serialize writes across API replicas.

Local storage has finite capacity. If it cannot save a change, the UI reports the failure. It is not encrypted storage, and it is cleared when the user clears site data. Guest playback history keeps the latest 200 locally cached events; signed-in history is paginated from the server. Export includes the account data fetched from the server, so finish pending sync first.

The browser's cached library is intended for one active editing tab. Concurrent edits on multiple devices are serialized by the API; there is no collaborative editing/merge protocol. Conflicting playlist reorder requests are rejected for refresh.

## Verification

- Unit tests cover player queue/repeat/shuffle, persistence failures, account mismatch and search races.
- API integration tests cover ownership, CSRF, credentials, duplicate writes, metadata isolation, repeat plays, reorder, export/deletion and database failures.
- Browser tests cover guest playlist workflows, search failures, account sync/reload/deletion, page history, deep links and actual audio playback controls at 320, 375, 768, 1058 and 1440 pixels.
- Lyrics tests cover provider matching/cache/rate-limit behavior, stale responses, timestamp parsing, full-audio synchronization and mobile preview behavior. Test lyrics are original fixtures.
- The backend integration suite and real-account browser scenario require `TEST_DATABASE_URL`; otherwise those tests are skipped. CI always supplies it.
- Dockerfiles and an Nginx configuration are provided in the [deployment guide](deploy/README.md). They still need validation in the target hosting environment.

## Layout

| Path | Purpose |
| --- | --- |
| [src/store](src/store) | Library sync and audio player state |
| [src/services](src/services) | Validated HTTP calls, provider fallback and storage |
| [src/components](src/components) | Navigation, player, track actions and dialogs |
| [src/views](src/views) | Discovery, search, playlists, library and settings |
| [backend](backend) | Authenticated API, database and migrations |
| [e2e](e2e) | Playwright browser tests |
| [deploy](deploy) | Hosting configuration and operational guidance |

## Remaining product work

These are not represented as finished features in the UI:

- Email verification, forgotten-password recovery and OAuth need provider setup.
- Full-length streaming, Spotify/YouTube imports and downloadable music require appropriate providers, permissions and licensing. Lyrics coverage depends on LRCLIB; automatic synchronization of preview clips requires a reliable clip start offset.
- Collaborative playlists/listening rooms, artist-follow release notifications, playlist folders, crossfade/equalizer, advanced skip/duration recommendations and PWA/offline audio need further product implementation.
- Production rollout needs HTTPS/domain configuration, backups/restore drills, monitoring, service-specific capacity/load tests and an operational owner.

The application is a functional preview-music product with stronger engineering foundations; production capacity is not established merely by passing builds.
