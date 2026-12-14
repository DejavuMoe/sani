# Architecture

<p class="lead">Sani is one Go process serving redirects, the JSON API, text and file shares, and the admin app. SQLite stores records and texts; files/ stores uploads. Cache hits avoid database writes, while cold loads and resource contention can still affect latency.</p>

## Where a request goes

<ArchDiagram />

## Routes

| Path | Handled by |
|---|---|
| `/` | A redirect to `SANI_ROOT_REDIRECT`, `/admin/` by default |
| `/admin/…` | The embedded admin app, a single-page app |
| `/api/v1/…`, `/api/admin/v1/…` | The [JSON API](../reference/api) |
| `/p/…` | The pages of [shared texts and files](../guide/usage#shares) |
| `/healthz` | Health check, answers `ok` |
| `/robots.txt` | Asks search engines to stay out of `/admin/`, `/api/` and `/p/` |
| `/favicon.ico` and friends | The admin app’s icons |
| Everything else | Short links |

A request for the [files domain](../reference/configuration#sani-files-url) is told apart by its host before any of these, and only ever reaches the handler that serves shared bytes.

## The hot path

`internal/server/redirect.go` handles `/{slug}`. A redirect goes through:

1. **Request checks.** Only `GET` and `HEAD` are accepted. A trailing `/` is dropped, and paths that can’t be a slug get a 404 without even touching the cache.
2. **The lookup key.** Unicode normalization (NFC) and lowercasing, so `/GitHub` matches `/github`, and the same word typed with different input methods matches too.
3. **The cache.** It’s split into 64 shards with a read-write lock each. A hit is one map lookup under a read lock. Slugs known not to exist are cached too and get a 404 right away.
4. **A cache miss.** A reader-pool query pairs committed and pending counts before caching the result. Cold loads coordinate with flushing for that snapshot; cache hits never wait for it. Concurrent misses for the same slug and cache epoch share one query. If invalidation happens during a load, requests that already started may use the old result, but it is not cached; requests starting after invalidation do not join that old load.
5. **Link state.** Turned off, expired, visit limit used up? Different cache entries for the same link share an atomic counter, so invalidation or eviction does not reset the allowance of in-flight requests.
6. **Counting.** A request that [counts as a click](../guide/statistics#counted) hands it to the click aggregator: an in-memory increment that never waits for a write.
7. **The response.** Append the query string, set `Location` and `Cache-Control`, and send the redirect status.

The 404 and 410 pages are rendered for each language at startup and split where the short link goes, so sending one takes three writes. Cached unknown slugs return immediately; scanning new slugs still triggers database queries. Negative caching does not replace ingress traffic limits.

## Where clicks go

`internal/clicks` spreads clicks over 32 shards by link ID. For each link it keeps the running total, the time of the last visit, clicks per day and clicks per referring site.

Every 2 seconds the aggregator takes everything out of the shards and writes it to SQLite as one batch in **one transaction**: link totals and last-visit times in `links`, and additions to `clicks_daily` and `referrers`. If the write fails, the batch goes back into memory for the next attempt.

Live totals use a shared counter instead of adding a database value and a committing batch read at different times. Daily charts and other aggregates use committed data. Only the cache, in-flight requests and pending batches retain counters; weak registrations are removed on collection. Pending referrers stay bounded at 64 plus “Other” per link, including failed-batch merges. See [Operations](../guide/operations) for shutdown ordering and failures.

## The database

SQLite comes from [modernc.org/sqlite](https://gitlab.com/cznic/sqlite), a pure Go implementation. Without cgo the binary links statically and runs in `distroless/static-debian13:nonroot` without a libc.

- **WAL mode** permits normal reads alongside writes, though pool and lock waits remain possible. It uses `synchronous=NORMAL`; see [Operations](../guide/operations) for power-loss durability.
- **One writer connection**: writes in this process queue up, and transactions start with `BEGIN IMMEDIATE`. External writers can still cause lock waits and errors.
- **A pool of readers**, capped at startup `GOMAXPROCS`, with a minimum of 4 connections.

| Table | Contents |
|---|---|
| `links` | Each link: kind, slug and lookup key, destination, title, settings, total clicks, last visit, deletion time |
| `contents` | What a text or file shares: a text’s body, format and line count, or a file’s name, type, SHA-256 and stored name |
| `tags` | Administrator tag names, normalized name keys and colors |
| `link_tags` | Link/tag assignments and display order, at most 5 per link |
| `clicks_daily` | Clicks per link per day |
| `referrers` | Clicks per link per referring site, at most 200 sites per link |
| `settings` | The password hash and the short domain from Settings |
| `sessions` | Sign-in sessions, stored as hashes of their secrets |
| `tokens` | API tokens, stored as hashes |
| `favicons` | Fetched site icons, one per host |

Shared files themselves are not in the database but in `files/` in the data directory, each under a random name; texts and files share the cache and click counting with links.

The schema version is kept in `PRAGMA user_version`; startup runs outstanding migrations in order, within one immediate write transaction. Schema 4 adds `tags` (name, normalized name key, color) and `link_tags` (link ID, tag ID, display order), with cascading foreign keys and an index for tag filtering. The non-reused `AUTOINCREMENT` link IDs introduced in schema 3 remain. Tag assignments and link updates share a transaction; redirect caches and target lookups do not read tags. Take a complete backup first; downgrades need the pre-upgrade backup.

## Background work

| Task | When | What |
|---|---|---|
| Writing clicks | Every 2 seconds | Writes the clicks in memory to the database as one batch |
| Purging deleted links | Every minute | Removes links deleted more than an hour ago, with their statistics |
| Purging sessions | Every hour | Removes expired sessions |
| Sweeping files | Every 10 minutes | Removes stored files no link refers to any more, and uploads that never finished |
| Fetching titles and icons | When links are created | At most 3 at a time, each for at most 20 seconds |

Upload requests share a file lifecycle read lock until the database owns the file or failure cleanup finishes. A sweep skips its turn while any upload is active, so continuous uploads delay orphan collection. Without active uploads, the sweep still checks file age and database references before deletion.

## Titles and icons

After a link is created, a background task fetches the destination: it reads at most 1 MiB and follows at most 5 redirects. The request carries your browser’s language preferences, so titles usually come in the language you read.

- **Title.** The first of `og:title`, `twitter:title` and `<title>`. For non-HTML files such as PDFs, the file name comes from the final URL's last escaped path segment, percent-decoded exactly once.
- **Icon.** Chosen from the icons the page declares: images close to 64 pixels and SVGs first, then `apple-touch-icon` and larger images, and `/favicon.ico` last, trying at most 4. An icon must be at most 256 KiB, and its content must really be an image.
- **Reuse.** Icons are stored by the full hostname; `www.example.com` and `example.com` have separate entries. An icon older than 30 days is fetched again when next needed. A failed refresh keeps the old image and becomes eligible to retry on demand after one day.

Each link's pending metadata belongs to its current task. Destination or title edits cancel or replace the task as needed; an explicit refresh replaces the current task. An old task cannot commit the new task's title state. Queued and running tasks track at most 1,024 links; excess work is marked failed for manual retry. During orderly shutdown, canceled queued tasks also attempt to record failure. On startup, Sani marks any metadata rows left `pending` by an unexpected shutdown as `failed` so you can retry them manually.

The fetcher checks destination hosts and direct dial addresses for private networks. With an environment proxy, the proxy's DNS and forwarding policy remain an operator trust boundary; see [Security](./security#fetching).

## The admin app

The admin app is written in Svelte 5 and TypeScript and built with Vite, without UI or icon libraries. The build output is precompressed with Brotli and gzip and embedded in the binary with Go’s `embed`. Responses honor `Accept-Encoding` quality values and exclusions when choosing Brotli, gzip or uncompressed `identity`, with no runtime compression; if no representation is acceptable, the server returns `406`.

Assets with hashed file names are cached for a year; `index.html` is revalidated every time and carries a strict Content Security Policy.

The server stays the single source of truth; the client keeps only two kinds of local state. The list's search, type, tag and sort live in the address bar's query string (written with `replaceState`, adding no history entries), and each history entry's scroll position is kept in `sessionStorage` and restored once the list has rendered after a reload or Back. Deletions are removed locally with undo first, then reconciled with the server's answer and put back in place if they fail. Statistics are prefetched after hover intent and cached briefly per link and range: an open within 30 seconds uses them directly, after that they show while a new request revalidates them.

Schema 5 rebuilds the tags table to accept normalized six-digit HEX colors as well as legacy named colors. IDs and link associations are preserved. The settings table also stores creation defaults. Back up before upgrading; v0.8.x cannot open schema 5, so a downgrade requires restoring the pre-upgrade database and files.

Schema 6 appends `contents.delete_key` with a unique nonempty index, backfills random keys for existing files, and does not rewrite resources or public URL paths. `/api/v1` and `/api/admin/v1` share input validation, resource creation/update, streaming uploads, SQLite and cache invalidation. The resource API checks a configured single domain; the global slug namespace remains unchanged.

Schema 7 adds an optional access password column (`password`, defaulting to empty string) to the `links` table. It is kept readable so the administrator can inspect and re-share it at any time; an empty string indicates no password protection. Versions v1.0.0 through v2.0.4 use schema 7 and require no database migration between them.
