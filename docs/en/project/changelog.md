# Changelog

<p class="lead">Every release’s changes are recorded here. Versions follow <a href="./versioning">semantic versioning</a>; from v1.0.0, documented public contracts stay compatible within each major version. Breaking changes include upgrade instructions here.</p>

## v2.0.5

2026-12-23 · Rework how expiry, visit limit and access password are set, fix the Vite advisory GHSA-p4f5-76q4-ffq7 in the docs site’s development dependencies, and update Go, Node and CI dependencies.

Upgrading from v2.0.0–v2.0.4 requires no database migration. The database remains on schema 7, and the HTTP API, configuration and CLI stay compatible. Take a [complete stopped-service backup](../guide/operations#backup-files) before upgrading.

- Expiry menu: each duration shows the moment it comes to, and a custom time already set shows in the menu too; the button then reads “In 7 days” rather than “7 days”. The custom time popover opens aligned with the menu instead of jumping to the other side, and starts from the end of the chosen duration. Editing a link that has expired starts from tomorrow rather than from a past date.
- Calendar: fix the calendar not turning to a typed date; mark today, and disable past days and months; always show six weeks, so changing the month moves neither buttons nor fields, and days of the neighboring months can be picked directly. The whole calendar is one <kbd>Tab</kbd> stop with arrow keys, Home, End, <kbd>PageUp</kbd> and <kbd>PageDown</kbd>; Space picks and Enter applies. Opening focuses the chosen day, so phones no longer raise a keyboard over the calendar.
- Messages: the line under the fields says how far off the time is and the time zone offset, instead of only naming the device time zone. Errors tell a time that has passed from one that isn’t valid, and use the same line, so the buttons below no longer shift.
- Visit limit and password: 1, 10 and 100 visits are one click away. Format problems in both now show after a short pause like in every other field, and focus returns to the field when “Done” can’t apply it. Icons in the accent color mark the expiry, limit and password that are set.
- Security and dependencies: the docs site’s Vite moves to 6.4.6, which fixes GHSA-p4f5-76q4-ffq7. It only affects the local development server; the admin app and release artifacts are not affected. Update `golang.org/x/crypto` to v0.62.0, `golang.org/x/net` to v0.65.0, `modernc.org/sqlite` to v1.64.0, Node to 26.15.1, the Go build image and CI actions.
- Tests: add unit and browser tests for expiry calculations, relative times and calendar keyboard use, and fix an intermittent failure in the icon retry test, where a click on Save could miss while the details were still sliding open.

## v2.0.4

2026-12-14 · Fix cross-origin redirects after password unlock, selection and command palette state races, file upload cancel button styling, parallel Settings saves and backend/accessibility edge cases, and remove proven unused legacy code and redundant tests.

Upgrading from v2.0.0–v2.0.3 requires no database migration. The database remains on schema 7, and the HTTP API, configuration and CLI stay compatible. Take a [complete stopped-service backup](../guide/operations#backup-files) before upgrading.

- Backend and sharing: update password-protected short-link unlock CSP `form-action` to `'self' https: http:` so cross-origin redirects at the destination succeed without burning clicks or leaking the locked destination origin before unlock; fix a slice panic on pathless absolute request URIs, default-port matching (`:443`/`:80`) for `SANI_FILES_URL`, orphaned `pending` metadata rows after an ungraceful restart or backup restore, `404 not_found` on idempotent `/uploads/{id}/complete` replays after link deletion, and `referrerHost` validation past the first uppercase letter.
- Admin state and uploads: opening an item from the command palette clears active multi-selection, and Sign out respects unsaved-editor guards and stays out of recent defaults; fix losing existing tags when creating via Enter before the tag catalog loads, late bulk-delete responses closing another item's editor, quick-shorten overwriting drafts or stalling behind tag creation, queued-paste focus, IME `isComposing` Enter in slug fields, and `/admin/new` re-copy dropping the access password. Restore styled danger button appearance and touch sizing for the file upload cancel action, exit uploading state as soon as creation succeeds, map proxy 413 upload errors to file size limits, and avoid labeling non-resumable validation errors as retryable.
- Details, Settings and polish: fix stale 404 statistics collapsing a newly opened detail panel, parallel Settings saves overwriting newer fields with stale config snapshots, keyboard re-entry on import, unlocked inputs during Settings saves, immediate Enter validation on invalid default slug lengths, mobile tag filter visibility for selected and untagged filters, 64-character password overflow/clipping, Escape in an editor menu closing the editor, the extra hairline in the shortcuts dialog, initial dark-mode `theme-color`, command palette search box styling collision, slug placeholder contrast, `Favicon` retry after host changes, and reduced-motion animations in list and detail transitions.
- Tests, dead code and release workflow: remove proven unused Go and Svelte dead code, unused component props/icons/i18n keys and no-op tests; add 42 frontend unit tests, 19 Playwright browser regressions and byte-equality checks between embedded and documentation import examples. When writing provenance to the public Sigstore transparency log fails, the release workflow retries after one minute and three minutes (three tries total), runs image provenance in its own job so reruns only re-attest without rebuilding, and drops leftover dependency-graph configuration from removed design tools.

## v2.0.3

2026-12-11 · Fix the Go HTTP/2 vulnerability GO-2026-7052, and polish the admin app: a command palette, deletions that take effect at once with undo, list views kept in the address bar, more forgiving input, and finished edge states and accessibility details.

Upgrading from v2.0.0–v2.0.2 requires no database migration. The database remains on schema 7, and the HTTP API, configuration and CLI are unchanged. Take a [complete stopped-service backup](../guide/operations#backup-files) before upgrading.

- Update the Go toolchain and container builder to 1.27.5 and `golang.org/x/net` to v0.64.0 (with `golang.org/x/crypto` v0.60.0) for the HTTP/2 vulnerability GO-2026-7052, which affects the server’s HTTP/2 handling and the metadata fetcher’s HTTP/2 client.
- Add a [command palette](../guide/usage#palette): press <kbd>Ctrl</kbd> <kbd>K</kbd> (<kbd>⌘</kbd> <kbd>K</kbd> on a Mac) or click the header button. Commands match in English or Chinese, by initials, fragments or full-width characters. Create items, change the type, sort or tag filter, start selecting, manage tags, jump to any Settings section, or switch theme and language; paste a web address to shorten it, or type a slug or title to open that item. Recent commands come first.
- Deletions are optimistic: the item leaves the list at once and undo is offered immediately. Undo pressed before the server answers restores the item once the deletion lands. If the deletion fails, the item returns to its place and the same notification shows why. While it shows, <kbd>Ctrl</kbd> <kbd>Z</kbd> (<kbd>⌘</kbd> <kbd>Z</kbd> on a Mac) outside a text field undoes it; the notification waits while hovered, focused or in a background tab, and returns focus where it was when closed.
- The search, type, tag and sort are kept in the address bar, so reloads, bookmarks and Back restore the view. Each history entry keeps its scroll position, so returning from Settings brings back both filters and position. Page changes slide in the direction of travel, unless reduced motion is on, and Settings sections open directly from anchors such as `#tokens`.
- Input is more forgiving: dates accept `2026/1/5` and `2026年1月5日`, times accept `930` and `9点30`, full-width digits work, and visit limits accept thousands separators. Format problems show after a pause or when leaving the field, clear as soon as the value is fixed, and show at once on Enter. Sign-in, setup and password changes warn about Caps Lock, and editing the field an error is about clears the error.
- Hovering or focusing a row for a moment prefetches its statistics, so details open with them in place; switching the statistics range shows figures on hand at once and refreshes them in the background. Actions that finish within 150 ms no longer flash a loading state.
- Edge states: the header shows when the browser is offline and refreshes once it reconnects; a search with no results offers to clear the filters, or to shorten the query when it is a web address; content pasted or dropped while an item is being created is queued and filled in afterwards.
- Details: tooltips wait for hover intent and never open on touch; touch targets are at least 44 px; charts on phones no longer block vertical scrolling and give light haptic feedback between days; dialogs and the palette close only for a press that starts on the backdrop and keep the page behind them from scrolling; focus moves to the neighboring item after a deletion; statistics use tabular figures.
- Add unit tests for command matching, filter parsing, forgiving input, the statistics cache and undo flows, and extend the accessibility audit to the command palette in both languages and themes.

## v2.0.2

2026-12-06 · Consolidate backend and frontend state machines, optimize redirect and storage hot paths, add executable invariant checks, and prune unused repository assets.

Upgrading from v2.0.0–v2.0.1 requires no database migration. The database remains on schema 7. Take a [complete stopped-service backup](../guide/operations#backup-files) before upgrading.

- The version under Settings → About links to GitHub: release builds open their release page, development builds the repository.
- Consolidate explicit state machines across backend redirect, unlock, click-flush, auth, upload and metadata-refresh flows and admin session, auth-form, list, share, dialog and tag-manager flows, with dedicated state-machine unit tests and an `untrack` fix preventing `TagManager` from stealing focus on `Resource` phase transitions.
- Reduce allocations and lock contention across redirect, cache, click aggregation and SQLite queries; split font CSS loading and remove dead code across Go and Svelte.
- Add executable Go and frontend invariant tests (including `links`-table JSON export/import column coverage) and repository-level checks for SHA-pinned Actions, `127.0.0.1` dev bindings and bilingual changelog consistency.
- Remove unused design prototypes and agent skill files, minimize repository instructions, align the CodeQL matrix to Go, JavaScript/TypeScript and GitHub Actions, and update the `distroless/static-debian13` base image, `golang.org/x/net` and GitHub Actions dependencies.

## v2.0.1

2026-11-19 · Fix bulk deletion undo, form popover placement, link exports and startup on an occupied port.

Upgrading from v2.0.0 requires no database migration. The database remains on schema 7. Take a [complete stopped-service backup](../guide/operations#backup-files) before upgrading.

- After a bulk deletion, Undo restores only the links deleted by that request. The list removes deleted rows and updates its count even if the refresh fails.
- Position form popovers using their rendered dimensions so they keep their viewport margin on short screens, even when their dimensions include fractional pixels.
- Read URL links and tags from a single SQLite snapshot when exporting JSON or CSV. The export retains the tag data needed to reimport those links if a tag is deleted during export.
- Bind the listen address before opening the data directory. If the running instance already owns that address, a second start fails before accessing stored data, leaving the running instance's upload chunks intact.
- Make `make check` fail on unformatted Go files or formatter errors. Playwright verifies the instances it starts, cleans up temporary data and reports startup and shutdown failures. CI collects failure traces from the test results directory.

## v2.0.0

2026-11-17 · Narrow the release platform matrix, adopt the distroless runtime, update dependencies and share CI builds. Database schema remains 7.

Upgrading from v1.0.0–v1.0.6 adds no database migration; existing APIs, short links and file URLs are unchanged. Confirm that the target host is supported, then back up the database, files and configuration together. Rollback requires that snapshot and the original version. See the ARMv7 and FreeBSD migration requirements below.

- Move the runtime from `scratch` to digest-pinned `distroless/static-debian13:nonroot`, with upstream-maintained CA certificates, time zones and base files; preserve UID/GID `65532:65532` and `/data`.
- Upgrade the toolchain to Node 26.13.1 LTS and update pnpm, SQLite, Ecoku and compatible frontend/test dependencies; retain cgo-free builds and the existing database schema.
- Include the visible selection in filter and sort button accessible names; use localized full dates for calendar buttons so their visible day numbers match their accessible names.
- Fix the VitePress docs search button's accessible name: use visible text and shortcuts on desktop, retaining the icon button's label on mobile.
- Skip the negative-cache lookup on redirect-cache hits, shortening the read-lock hold time while preserving miss caching, shared concurrent loads and invalidation semantics.
- Share application and legacy-upgrade build artifacts from the same commit across parallel E2E, HTTP/backup, container and archive jobs; combine container storage and rollback checks, separate dependency and Go compilation caches and run isolated E2E files concurrently. Releases still require exact-commit CI gates; add weekly base-image, Go module and Actions update checks.
- Update artifact upload/download, mise, CodeQL and container-login Actions; align reusable Action pins with the workflows and include them in Dependabot updates.
- Disable Node's experimental file-backed storage in unit tests to remove the `localStorage` warning after the Node upgrade; browser storage remains covered by E2E.

### Breaking changes

- Stop building and publishing Linux ARMv7 (32-bit) and FreeBSD artifacts. Container images support only `linux/amd64` and `linux/arm64`; archives cover the six amd64/arm64 combinations for Linux, macOS and Windows. Historical release artifacts remain available.
- ARMv7 users must move to a supported 64-bit system; FreeBSD users must move to a supported system or maintain and validate their own source builds. Stop the service, back up the database, files and configuration, then follow [backup and restore](../guide/operations#backup-files) on the new host. Historical 1.x artifacts remain available, but no separate 1.x security-fix branch is maintained. This distribution compatibility change ships as v2.0.0 under the [versioning policy](./versioning).

## v1.0.6

2026-11-17 · Refine the composer, expiry and editor interactions and accessibility, and align the bilingual documentation. Database schema remains 7 with no new migration.

Upgrading from v1.0.5 needs no data migration; APIs, public contracts and existing links are unchanged. Take a complete snapshot as described in [backup and restore](../guide/operations#backup-files) before upgrading.

- Fix double horizontal/bottom padding in tag manager and leave-editor dialogs, and clamp the custom expiry popover within short viewports.
- Improve keyboard reachability and accessibility in the date/time editor and expiry picker (reaching “Done” via `Tab`, keeping `aria-expanded="true"` while the custom time popover is open, exposing the selected expiry in the accessible name, and enlarging mobile touch targets).
- Align title input height, focus/invalid rings, creation button insets, and static loading placeholders across the link and share composers, with ellipsis truncation for narrow-viewport placeholders.
- Make the link editor’s “Cancel” button discard directly, fix `Resource` state-machine edge cases and text preview update error alerts, reset list state on sign-out, and update the docs homepage interactive demo.

## v1.0.5

2026-11-17 · Update Go and module dependencies for security fixes, and reorganize the bilingual documentation. Database schema remains 7 with no new migration.

Upgrading from v1.0.4 needs no data migration; APIs, public contracts and existing links are unchanged. Take a complete snapshot as described in [backup and restore](../guide/operations#backup-files) before upgrading.

- Update Go and the container builder to 1.27.4 for GO-2026-6859, and upgrade golang.org/x/net to v0.62.0 and golang.org/x/crypto to v0.59.0 with their required Go module dependencies.
- Reorganize the Chinese and English usage guides and navigation, correct the preflight backup filename, document the missing CLI command and schema 7, and clarify upgrade requirements.

## v1.0.4

2026-11-09 · Show a neutral notice instead of a refresh failure when unsaved edits pause list updates, fix link states shown during refresh and enabling, and align the first-load placeholder with the list. Database schema remains 7 with no new migration.

Upgrading from v1.0.3 needs no data migration; the API, public contracts and existing links are unchanged. Take a complete snapshot as described in [backup and restore](../guide/operations#backup-files) before upgrading.

- Show a neutral notice when unsaved edits pause list updates, then refresh automatically after saving, discarding or reverting the draft. Navigation requested during a save continues after success; a failed save keeps the editor open.
- Clear stale pagination errors after a successful refresh and avoid briefly showing expired or exhausted links as active when enabling them.
- The placeholder shown while the first page of links is slow to load now lines up with the list: it shows the real header, and its row height, columns and the phone’s stacked layout match the list, so nothing moves when the links arrive. Its bars use a clearer interface colour.

## v1.0.3

2026-11-02 · Restore the Enter key badges on the creation buttons and give all three one size and style. Database schema remains 7 with no new migration.

Upgrading from v1.0.2 needs no data migration; the API, public contracts and existing links are unchanged. Take a complete snapshot as described in [backup and restore](../guide/operations#backup-files) before upgrading.

- Bring back the Enter key badges on the Shorten and Share buttons in place of tooltips; the link, text and file creation buttons now share one height, corner and badge style.

## v1.0.2

2026-11-02 · Improve expiry selection and the creation buttons, and align admin controls on shared styles and states. Database schema remains 7 with no new migration.

Upgrading from v1.0.1 needs no data migration; the API, public contracts and existing links are unchanged. Take a complete snapshot as described in [backup and restore](../guide/operations#backup-files) before upgrading.

- Show custom expiry in a popover without stretching the creation form. Apply commits the date and time; Cancel, Escape and outside dismissal preserve the previous value.
- Add an hour and minute chooser alongside typed time entry, with keyboard controls. Unify the size and state styling of link, text and file creation buttons; their keyboard shortcuts now show in a tooltip.
- While a file uploads, the Share button shows the percentage again.

## v1.0.1

2026-10-24 · Correct the random distribution of generated access passwords. Database schema remains 7 with no new migration.

- Remove modulo bias from generated access passwords with rejection sampling, giving each allowed character equal probability. Existing passwords are unchanged.

Upgrading from v1.0.0 needs no data migration and preserves public interfaces and existing links. The fix applies to newly generated passwords; it does not rotate existing passwords. Use the link editor to generate a replacement if needed. Take a complete snapshot before upgrading as described in [Backup and restore](../guide/operations#backup-files).

## v1.0.0

2026-10-24 · First stable release, establishing compatibility guarantees for public contracts throughout 1.x. Access passwords, and a new visual system for the admin app and visitor pages. The database moves to schema 7.

- Links, texts and files can have an access password. When creating, expiry, visit limit and password sit side by side next to the submit button; the password opens with a readable six-character code, so Enter accepts it. The clipboard and the toast then carry the link and its password. The list marks protected links with a lock, the details show or copy the password, and the editor changes or clears it.
- Visitors first see a password page with only the short address on it, which works without script. Short links ask every time; texts and files stay open in that browser for 12 hours, and their raw and download links carry a parameter valid for an hour. Wrong passwords don’t count as visits, and five within a minute from one visitor for one link make them wait. A new password, or a restart, asks again.
- The API’s link object and create and update requests gain a `password` field and the `password_invalid` error; JSON and CSV exports and imports carry it; protected shares no longer return `rawUrl` from the admin API.
- The admin app and visitor pages use Radix Colors (Slate, Indigo, Red, Green, Amber), 0.5px lines, four type sizes, concentric corners and shadows only on floating layers. Hover is instant and layers move with a 250ms ease-out. Dot separators and explanatory filler are gone, and the selected row is tinted instead of edged. Tag presets are now Radix step 9; saved colors stay as they are.

### Upgrade and rollback

v1.0.0 begins the [1.x compatibility promise](./versioning#stable), preserving existing public addresses and access without passwords. Upgrading migrates the database to schema 7. Back up first as in [Backup and restore](../guide/operations#backup-files); rolling back means restoring the full pre-upgrade snapshot, since older versions refuse schema 7.

## v0.9.10

2026-10-24 · Fix draft protection, chart range changes, encoded short-URL searches and narrow detail layouts. Database schema remains 6 with no new migration.

- Fix discarded drafts remaining in the editor and disabling subsequent leave warnings after changing sort order, search or content type. Reopened editors retain full draft protection.
- Fix chart rendering errors when shortening a date range with the keyboard while hovering. Track the hovered day by date so the chart stays consistent with the selected range.
- Fix clipped detail content on narrow screens when QR codes, metadata and access rules competed for one row. Wrap the sidebar to the available width and give access rules a full row in both languages and themes.
- Find Unicode short URLs encoded by the browser, including text and file share URLs. Apply the same matching rules after saving, statistics refreshes and failed-operation rollbacks; preserve literal percent characters in ordinary searches and destination URLs.

## v0.9.9

2026-10-23 · Fix database paths and Unicode identity comparison, and update the Go toolchain. Database schema stays at 6 with no new migration.

- Fix database paths containing `%`, `#` and other URI characters being interpreted as URIs. Database opening, password changes, backups, upgrade snapshots and read-only preflight now consistently use literal filenames, with relative and absolute path coverage on Windows and Linux. Database schema stays at 6 with no new migration.
- Align Unicode case comparison in tag and slug editors with the server and list search: Greek final sigma stays distinct, while dotted capital `İ` correctly matches plain `i`.
- Align the Go toolchain and container builder on 1.27.3 to fix the GO-2026-6809 certificate-trust issue in `crypto/x509`.

If an older version used a data directory containing `%` or `#`, stop the service before upgrading, check the actual database location, and back up the database and shared files. This fix does not automatically locate or move data previously written to the wrong path; verify which instance owns the data before restoring it to the configured directory.

When upgrading from v0.9.5–v0.9.8, follow [backup and restore](../guide/operations#backup-files), replace the binary or pin `ghcr.io/dejavumoe/sani:v0.9.9`, then reload the admin app to continue using the existing schema 6 data. Upgrades from v0.9.4 or earlier still require the API adjustments and migration steps under [upgrade and rollback](../guide/operations#upgrade).

## v0.9.8

2026-10-18 · Clarify session cookie boundaries behind reverse proxies. Database schema stays at 6 with no new migration.

- Document the TLS, trusted-proxy and local HTTP boundaries: with the repository's Nginx and Caddy templates, HTTPS sessions carry `Secure`; local HTTP stays supported.

When upgrading from v0.9.5–v0.9.7, follow [backup and restore](../guide/operations#backup-files), replace the binary or pin `ghcr.io/dejavumoe/sani:v0.9.8`, then reload the admin app to continue using the existing schema 6 data. Upgrades from v0.9.4 or earlier still require the API adjustments and migration steps under [upgrade and rollback](../guide/operations#upgrade).

## v0.9.7

2026-10-11 · Fix 23 reproduced issues in the admin app, metadata tasks, imports and operations tools. Database schema stays at 6 with no new migration.

- Preserve editor and composer drafts across session expiry for manual saving after sign-in, including recovery when the initial text load failed authentication. Canceling selection leaves no hidden selected rows, and deletion respects draft protection. Deliberate sign-out still clears drafts.
- Restore rows after failed deletion under short-URL searches and remove rows and counts that no longer match after saving. Search consistently handles Unicode case and NFC, with wildcard characters treated literally.
- Validate new visit limits as integers from 1 to 10¹²; only blank input means unlimited. Preserve unchanged larger imported limits when editing other fields. Failed upload retries recalculate relative expiry, while resumed chunk sessions retain their original deadline.
- Parse decimal/exponent JSON integers exactly, skip rows with invalid counters or visit limits, and reject fields belonging to other resource kinds during chunked upload. Explicit default ports no longer bypass self-link checks.
- Commit metadata only for its current task, cancel or replace superseded tasks on metadata-affecting edits or refreshes, and settle canceled queued work during orderly shutdown. Decode file titles once, retain stale icons after failed refresh with a one-day retry delay, and use the full hostname for `www` favicon lookup.
- Honor `Accept-Encoding` quality values and exclusions. Public text pages try a compatible copy method when the clipboard API is absent or rejects, then show success or manual-copy feedback.
- Encode special characters in setup links, reject setup codes made only of ignored separators, and trim healthcheck listen addresses consistently with startup.
- Correct systemd symlink-directory backup instructions and literal dollar escaping in generated Compose root URLs.

When upgrading from v0.9.5 or v0.9.6, follow [backup and restore](../guide/operations#backup-files), replace the binary or pin `ghcr.io/dejavumoe/sani:v0.9.7`, then reload the admin app to continue using the existing schema 6 data. Upgrades from v0.9.4 or earlier still require the API adjustments and migration steps under [upgrade and rollback](../guide/operations#upgrade).

## v0.9.6

2026-10-11 · Fix missing authentication on admin import example downloads . Database schema stays at 6 with no new migration.

- Require management API authentication for admin CSV/JSON import example downloads; old `/admin/examples/...` static URLs return 404. Downloads disable caching and session cookies remain scoped to `/api/`. Examples contain fixed demonstration data, never instance content.
- Block static downloads even when an older frontend build still contains example files.

When upgrading from v0.9.5, follow [backup and restore](../guide/operations#backup-files), replace the binary or pin `ghcr.io/dejavumoe/sani:v0.9.6`, then reload the admin app to download examples. Replace bookmarked old example URLs with the new admin links. Upgrades from v0.9.4 or earlier still require the API and schema-6 migration steps under [upgrade and rollback](../guide/operations#upgrade). Existing public share URLs and instance data remain unchanged.

## v0.9.5

2026-10-10 · Release the compact interface and new Sani HTTP API, with migration to database schema 6. **This release includes breaking changes as a one-time exception to the patch rule**; read the steps below and the [versioning note](./versioning#v095-exception) before upgrading.

### Breaking changes

- Replace old management routes with `/api/admin/v1` and switch the embedded app, exports, icons, uploads and automation examples together. Existing public URLs, IDs, passwords, tokens and sessions remain valid.
- Add Sani resource API `/api/v1`: 12 operations with POST 201, PATCH 200, DELETE 204, Bearer authentication and structured errors. GET never mutates resources. Reject unsupported protection and domain inputs. Archive the v0.9.4 API reference alongside the new documentation.
- Admin JSON and multipart uploads also reject unknown fields; JSON rejects trailing data so unsupported protection inputs cannot appear to succeed.
- Schema 6 adds stable opaque file deletion keys. Pending migrations run in one transaction, with preflight and a database safety copy before upgrading. Resource deletion is permanent; management deletion stays restorable.
- **Upgrade steps:** export JSON from the old admin app; stop cleanly; snapshot database, shared files and deployment configuration; run new-binary preflight; start and verify old addresses. Normal upgrades migrate in place, without reimport. Roll back only with the old binary/image and the complete pre-upgrade snapshot. See [operations](../guide/operations#upgrade).
- Add atomic identity checks between rename and updates/permanent deletion, raw JSON UTF-8 validation, database/WAL/SHM write-access preflight and failed-migration copy cleanup.

- Correct documented day storage, cache capacity, referrers and units.
- Keep menus inside short viewports and clean up listeners on unmount; make scrolling docs tables keyboard reachable with visible focus. Update token examples.

### Interface refinements

- Size empty slug fields for their placeholder and shorten the English hint to avoid clipping. Refresh actual documentation and README screenshots, using English for landing images.
- Share compact sizing across buttons, fields and segmented controls; reuse numeric/unit inputs with regular weight and start alignment. Refine settings and tag spacing, bilingual typography, stable busy-button width, Home/End navigation and reduced motion.

## v0.9.4

2026-10-10 · Fix missing tag management, lost draft/refresh state and inconsistent interface controls. Database schema remains 5 with no new migration; existing share URLs, configuration defaults and file contents stay unchanged.

- Restore readable button text immediately when enabled; version documentation screenshots by content so updated pages do not reuse stale images.
- Unify control sizes: 32px desktop toolbars, 36px fields and 38px menu rows, with 44px controls on narrow or touch screens. Align tag search and filters, management entry styling and About typography.
- Complete tag management with search, unused tags, global editing and atomic deletion that retains content.
- Protect submitted drafts and unsaved item edits; preserve loaded pages and selection during refresh.
- Distinguish query, pagination, statistics and token errors from empty data, with retry actions.
- Clarify Links / Text / Files, counts, access limits and export versus backup; download all skipped import records.

Before upgrading from v0.9.3, back up the database, files and configuration using [backup and restore](../guide/operations#backup-files), then replace the binary or pin `ghcr.io/dejavumoe/sani:v0.9.4`. Check Manage tags and creation/editing for all three content types. Deleting a tag removes its associations from all items while keeping the items; it cannot be undone. Use disposable tags when checking deletion.

## v0.9.3

2026-10-09 · Fix share slug lengths not matching their settings, detail preview jitter and controls abruptly growing on narrow screens. Database schema stays at 5; the first startup only initializes missing independent share-length settings, with no new schema migration.

- Fix admin inputs, save buttons and tag controls abruptly growing at the 640px breakpoint. Keep text/code creation and editing typography consistent, with separate touch-input font sizing and switch hit areas that preserve the compact layout.

- Configure generated slug lengths independently by type: new installations default to 5 for URL `slugLength`, 10 for text/code `textSlugLength` and 10 for `fileSlugLength`. Each accepts integers 3–32 and persists independently. Add the fields to config GET/PATCH and `configSources`; `SANI_TEXT_SLUG_LENGTH` and `SANI_FILE_SLUG_LENGTH` each override and lock their own setting.
- On the initial upgrade, save missing share-length settings as `max(10, legacy effective URL slug length)`, preserving longer legacy values. Later URL-length edits no longer affect shares. Existing and manually chosen slugs stay unchanged; shares always exclude look-alikes. Values below 10 are honored with a guessing-risk advisory, without silently raising them to 10.
- Fix text/code detail preview jitter when statistics ranges change or list/timer refreshes run: retain loaded content and scroll position instead of repeatedly clearing the body. Content-version changes still refresh the body, with explicit initial-loading and failure/retry states.

Before upgrading from v0.9.2, stop the service cleanly and back up the database, files and configuration as described in [backup and restore](../guide/operations#backup). Replace the binary or pin `ghcr.io/dejavumoe/sani:v0.9.3`, then check all three lengths in Settings → Creation defaults. To generate five-character text/code share slugs, set that field to 5 independently. Existing links and content stay unchanged.

## v0.9.2

2026-10-09 · Fix environment proxy isolation and backup file permissions with reproducible security regressions. Database schema stays at 5 with no new migration.

- Fix direct requests borrowing the environment proxy's address exemption. Requests matching `NO_PROXY` use a separate connection pool and always check the public IP at dial time, blocking DNS rebinding to the configured private proxy address and port. Only requests actually routed through a proxy may delegate failed local DNS lookups. Dedicated metadata proxy IP pinning is unchanged.
- Create `sani backup FILE` with `0600` permissions from the start, atomically reject existing files and symlinks, and remove incomplete output on failure. The host shell still controls stdout backup permissions; bilingual examples now use `umask 077` and prevent overwrites. Existing backup permissions are unchanged and should be reviewed after upgrading.

## v0.9.1

2026-10-09 · Fix admin proxy configuration and control styling. Database schema stays at 5 with no new migration.

- Restore compact Settings rows with one centered Direct/HTTP(S)/SOCKS5 segmented control. Align paired domain, token and password actions, retaining touch sizes on narrow screens.
- Configure proxy hosts, ports and optional authentication directly in Settings, effective for new requests after saving. Never return saved passwords; changing a proxy or account requires re-entry. Add real connection testing without saving or direct fallback, preserving environment overrides.
- Replace native controls with app-styled RGB sliders, a calendar with date/time text fields, and hover/focus tooltips. Keep HEX/RGB/HSL entry, keyboard access and both themes.
- Align bilingual settings, API and credential-storage documentation. Saved proxy passwords are included in the database and backups without encryption; this change does not alter the database schema.
- Update the Go toolchain and Docker builder to 1.27.2 and `golang.org/x/net` to 0.60.0 to fix known security vulnerabilities found by release checks.

## v0.9.0

2026-10-09 · Editable tag colors, creation defaults, a dedicated metadata proxy and chunked file uploads, with consistent admin interactions. First startup migrates to schema 5; read the upgrade notes below.

- Add 12 muted tag presets, the system color picker and HEX/RGB/HSL input, stored as six-digit HEX. Edit existing tag names and colors in place across all references; legacy named colors remain supported.
- Add persisted settings for generated slug length, look-alike character exclusion, file size and off/direct/proxy metadata fetching. Explicit environment values take priority and lock their corresponding controls. Generated share IDs remain at least 10 characters.
- Default to a 99,000,000-byte file limit when unset, configurable to 1–4096 decimal MB in Settings. Files over 25,000,000 bytes use sequential independent requests, retrying from the last confirmed offset in the current page. Cancellation, expiry and restart reclaim fragments; a share is published only after full validation. Limit pending uploads to 2 per credential, 8 per instance and 8 GiB of reserved space.
- Add optional `SANI_META_PROXY` for HTTP, HTTPS or SOCKS5 with optional authentication. Dedicated mode pins verified public target IPs while retaining Host/TLS SNI, ignores NO_PROXY and never falls back to direct connections. Proxy credentials stay on the server; refreshing with fetching disabled preserves existing metadata.
- Limit imports to native Sani CSV/JSON and explicit Shlink formats, with downloadable Sani examples. Remove other products’ aliases and arbitrary wrappers; reject unrecognized formats before writing. Verify an unmodified Shlink CSV against an isolated database and repeated imports without duplicate links or counts.
- Soften composer focus halos and upload hover; unify keyboard, copy, open and Enter icons and action buttons. Keep hidden creation panels out of focus order and prevent long domains from widening narrow Settings pages.

### Incompatible changes and upgrade

- **Database schema 5:** extend tag color constraints while retaining tag IDs, link associations and statistics. Stop the service cleanly and back up the database, `files/` and configuration before upgrading. v0.8.x and earlier cannot open schema 5; rollback requires the matching full pre-upgrade backup, not just the old image. See [backup and restore](../guide/operations#backup).
- **Import allowlist:** product-specific Sink, YOURLS, Kutt exports and arbitrary JSON wrappers are no longer supported. Native JSON requires `app: "sani"`, `version: 1` and `links`. Convert other sources using the [standard examples](../guide/import-export). Existing links and duplicate-slug handling are unchanged.
- **File limit units:** the unset default and Settings use decimal MB. Explicit `SANI_MAX_FILE_MB` retains its existing MiB semantics and takes priority over Settings. Chunking does not bypass the whole-file limit; resume across reloads or server restarts is not supported. Review proxy body limits, timeouts and `/api/` cache rules as needed.

## v0.8.0

2026-10-08 · Fix original Shlink CSV imports and caching of limited access; document CDN rules and shared-file cleanup. Database schema stays at 4 with no new migration.

### Fixed

- Import the Shlink Web Client's original `short_urls.csv`, recognizing pipe-separated tags and retaining slugs, destinations, titles, creation times and total visits. Keep Sani CSV's JSON tag format and validation limits unchanged. Add import, repeated-import and admin upload regression coverage.
- Send `Cache-Control: no-store` for redirects with expiry or a visit limit, preventing 301/308 caches from bypassing later checks. Unlimited permanent redirects still allow one day of caching. Invalid Range and other text/file download errors also retain `no-store`.
- Default to a `./sani-data` bind directory and prevent Docker from creating it automatically. The homepage, both READMEs, quick starts, deployment pages and builder initialize permissions for `65532:65532` before startup and document repairs for existing directories. Back up and migrate existing named-volume data before changing the mount.
- Replace the browser-native time zone dropdown with a custom searchable menu matching the site, with keyboard selection, mobile touch support and both themes.

### Documentation

- Document Cloudflare rules that bypass both application hosts by default and cache only admin build assets, plus the inability to recall permanent redirects already cached by browsers.
- Clarify that expiry, exhausted visits and disabling do not delete content. Explain soft deletion, asynchronous cleanup, slug reuse, retained backups and SQLite WAL/SHM files, correcting destruction-after-reading and strict one-hour restoration claims.

### Incompatible changes

Redirects with expiry or a visit limit now disallow caching, so cache-dependent clients must reach the origin for validation. HTTP status codes and destinations are unchanged. The default Compose mount changes from a named volume to a bind directory that must be initialized first; do not replace an existing mount with the new example without migrating its data.

- Back up the database, files and configuration, then update the image to `ghcr.io/dejavumoe/sani:v0.8.0`. Existing installations should keep their current data mount, such as `./data:/data`; changing directories to match new examples is unnecessary. Review CDN rules and purge previously cached dynamic responses; browser-cached permanent redirects may survive until their original expiry. Before importing Shlink data, review expiry, disabled state and visit limits absent from the export, then check `created` / `skipped` afterward.

## v0.7.0

2026-10-08 · Align release and image tags, fix the deployment configuration builder, and document container data directory permissions. Database schema remains at 4.

### Breaking changes

- **Container image tags:** from v0.7.0, Git tags, GitHub Releases and GHCR image tags match, retaining the full `v` prefix. Releases no longer publish `latest`, major or minor floating tags; old image tags are retired. Back up, change the image in Compose or deployment scripts to `ghcr.io/dejavumoe/sani:v0.7.0`, then run `docker compose pull && docker compose up -d`. This change does not alter the database schema.

### Fixed

- Pin Compose and the configuration builder to an explicit version; reject releases whose Git tag differs from the template. Align bilingual quick starts, downloads and image verification examples with the full version.
- Document named volumes versus bind mounts, `65532:65532` ownership setup, and a data-preserving repair for SQLite database-open failures.
- Use a full time zone selector, retaining the browser's zone and including UTC. Correct form alignment, narrow-screen file tabs and actions, and the width of highlighted scrolling code.

## v0.6.0

2026-10-08 · Harden concurrency boundaries for sessions, caching and file uploads, and improve imports, exports, admin state and bilingual documentation checks. Read “Incompatible changes” before upgrading.

- Advance each link's update timestamp in commit order for edits and bulk enable/disable, so requests committed late or within the same millisecond are not mistaken for stale responses by the admin app. Metadata refreshes still preserve the timestamp.
- Validate expiry consistently across creation, updates and imports. Send a success status only after JSON encoding succeeds; encoding failures return `500 internal`.
- Use standard HTML character escaping in JSON responses without changing decoded field values or JSON import/export content.
- Protect temporary and renamed files for the full upload request until database ownership or failure cleanup, preventing the file sweeper from removing active uploads.
- Decide whether to refetch a title from the latest row inside the write transaction, preserving concurrently saved manual titles during URL updates and metadata refreshes.
- Ignore late list and text responses to preserve saved or deleted data. Retry stale pagination and refresh counts after deletion. Failed sign-out keeps the authenticated interface and shows an error that can be retried.
- Reject session issuance from a password verification that predates a password change. Admin changes, environment synchronization and CLI resets update the password and revoke sessions atomically; a failed revocation rolls back the password.
- Prevent requests after cache invalidation from joining an older load, so disabling or renaming links and shares takes effect for new requests.
- Limit HTML icon candidates to 32 and base and HTTP(S) icon URLs to 8192 bytes to bound relative-URL expansion.
- Bookmarklet and phone shares now prefill the URL and title for review. Click “Shorten” to create or reuse a link.
- Prefix potentially executable spreadsheet fields in CSV exports; use JSON for lossless migration. Prevent very large imported click counts from overflowing statistics, saturating at the int64 ceiling while retaining exact integer counts within range.
- Add Ecoku comments to documentation pages, with Chinese and English UI and light/dark themes. Each page has its own discussion; theme changes preserve comment drafts.

### Incompatible changes

Upgrading from v0.5.0 keeps the database at schema 4 with no new migration. This minor release includes the behavior changes below under the [versioning policy](./versioning). Stop the service cleanly and back up the database, `files/` and configuration before upgrading; review password configuration and import/export workflows. See [backup and restore](../guide/operations#backup) for the complete procedure.

- **CSV formula protection:** fields that could trigger spreadsheet formulas gain an apostrophe prefix. Reimporting retains that prefix and can change original titles and other fields. For lossless migration of URL links and tags, export Sani JSON again from the original instance. Do not strip apostrophes in bulk: they may be original content. Full instance recovery still requires matching backups of the database, files and configuration.
- **Bookmarklet and phone shares:** incoming URLs and titles only prefill the form; review and confirm creation manually. Workflows that relied on automatic creation must use the authenticated API or keep the manual confirmation step.
- **Password length:** setting or replacing a password requires at least 8 Unicode code points and at most 1,024 UTF-8 bytes, consistently across the API, `SANI_PASSWORD` and `sani passwd`. Multibyte characters count toward the byte ceiling. Check environment configuration before upgrading: an oversized password prevents startup. Reset an existing oversized password through `sani passwd`; a successful reset revokes sessions. Rejected passwords leave the stored password and sessions unchanged.
- **Expiry:** creation and updates require a future RFC 3339 time whose UTC year is within 0000–9999, stored with millisecond precision. Imports skip a row with `expires_invalid` when a nonempty expiry is malformed, predates the Unix epoch or exceeds the UTC range, instead of silently making the link permanent. Unix seconds are checked for overflow before conversion to milliseconds. Review `skipped`, correct the input and retry; use an empty value or import value `0` when permanent validity is intended.

## v0.5.0

2026-10-07 · Add tag grouping, filtering and portable imports/exports, and refine mobile interactions and deployment documentation. First startup migrates to schema 4; read “Database upgrade” before upgrading.

### Added

- Select or create colored tags when creating and editing URL, text and file shares. Filter by a tag or Untagged alongside search and type filters, with global tag counts. Desktop and mobile retain the existing layout; creation time stays in link details.
- Authenticated tag APIs and optional link tag assignments/filtering. JSON/CSV exports and imports preserve tag names, colors and assignments, and older exports still import.
- Assign up to 5 tags per link, with names up to 24 Unicode code points, 5 colors and case-insensitive deduplication. Tags are private to the administrator and never appear on visitor pages.

### Database upgrade

- Startup automatically migrates to schema 4, adding `tags`, `link_tags` and a filter index. Existing links start untagged; link IDs, content and statistics are preserved.
- Stop the service cleanly and back up the database, `files/` and configuration before upgrading. To return to v0.4.0 or earlier, restore that complete pre-upgrade backup; old binaries cannot open schema 4. See [backup and restore](../guide/operations#backup).

### Fixed

- Prevent delayed statistics or metadata responses from overwriting newly saved tags and other link edits.
- Keep mobile tag popovers clear of the reserved scrollbar gutter, and prevent hidden chart data tables from adding blank space to the page.
- Fix the deployment builder rewriting download hostnames in nginx and Caddy configurations. Preserve the full input and check generated hostnames, environment variables and certificate paths during docs builds.
- Clarify that the main domain serves both short links and `/p/` share pages, while the download domain serves downloads and raw text. Update the builder hints, deployment guide and configuration reference in both languages.

## v0.4.0

2026-10-06 · Correct visit counting, persistence and shutdown behavior, and improve backup guidance and the documentation. Read “Breaking changes” first if you use file visit limits.

### Breaking changes

- Each successful `200`/`206` content GET that meets the [counting rules](../guide/statistics#counted) counts as a visit for files and raw text, including resumed, nonzero-start and suffix ranges. `304`, `412`, `416` and file-open failures do not consume visits. Raise or disable the visit limit for clients that use multiple ranges; retries after disconnects consume a new visit too.
- The database migrates to schema 3 with non-reused link IDs. Back up the database and files before first start. Downgrading requires the complete pre-upgrade backup; old binaries cannot open schema 3.

### Fixed

- Recreated links cannot inherit pending clicks from a deleted link’s reused ID.
- API totals do not double-count a committing batch; concurrent requests and replaced cache entries share the same allowance.
- Failed-batch merges keep referrers bounded while preserving accumulated clicks.
- Shutdown waits for requests and background work, gives the final flush its own deadline, and exits nonzero on failure. Deployment examples allow 30 seconds to stop.
- The demo seed script no longer prints passwords.

### Documentation and dependencies

- Correct online file-backup and two-second loss promises, distinguish live totals from committed aggregates, and check version consistency and critical documentation semantics.
- Fix the `source-map-js` build dependency vulnerability, update SQLite and build tools, and add CodeQL checks for Go, JavaScript/TypeScript, Python and GitHub Actions.

### Upgrading

1. Before upgrading from v0.3.1 or earlier, stop every Sani instance and confirm a clean exit, then back up the full data directory and current configuration. With file shares, the database and `files/` must come from the same stopped-service interval; see [paired backups](../guide/operations#backup-files).
2. Review visit limits for files and raw text. Resumed downloads, multiple ranges and retries after disconnects can consume several visits; raise or disable the limit as appropriate.
3. Update the binary or image and start Sani. The database migrates automatically to schema 3. Configuration options and HTTP API data structures are unchanged; check health, login, existing short links, file downloads and statistics.
4. To downgrade, stop the new version, restore the complete pre-upgrade backup into an empty directory or new volume, and then run the old version. Do not open the migrated database with an old binary or mix database and file snapshots taken at different times.

## v0.3.1

2026-10-05 · Fixes to the admin app's layout, feedback and accessibility.

### Improved

- When editing a link, every field, the redirect choice and the enabled switch share one height, and the slug field no longer collapses.
- Pick, kind and sort sit together at the top right of the list, and a small arrow marks the column it is sorted by.
- In a link's details, the last visit sits on the same baseline as the figures beside it, and today's bar in the chart is lighter, since the day isn't over.
- Code previews use the text color instead of a gray that looked disabled.
- On first run, the empty list shows a few fading outline rows above its message.
- Several toasts line up in one column.
- When creating a link, the custom slug field grows with what you type, so long slugs stay visible.
- Accessibility: the “available” slug status meets AA contrast, the offline and new-link pages have a top-level heading, screen readers announce the list while it loads, and the curl example in Settings can be scrolled by keyboard on phones.

### Maintenance

- The repository's default branch is now `master`. CI and links to source and deployment files in the documentation follow it. If you follow updates from source, switch to `master`.

### Upgrading

Upgrading from v0.3.0 requires no configuration changes. The database schema and HTTP API are unchanged.

## v0.3.0

2026-10-01 · Texts and files: share a note, a piece of code or a file from the same dashboard. If you script against the API, read “Breaking changes” first.

### New

- **Texts and files.** The Text and File tabs above the link box share a text, as plain text or monospace code with line numbers, or a file up to 64 MB. Paste a block of text or a file anywhere on the page to start. Visitors open them at `/p/{slug}`, where they can read, copy or download; expiry, visit limits, the off switch and statistics work as for links. See [Everyday use](../guide/usage#shares).
- **A files domain.** Raw text and file downloads come from a second domain set with [`SANI_FILES_URL`](../reference/configuration#sani-files-url), pointed at the same Sani, which serves nothing else and holds no session. Sharing files needs it; texts work without it. [`SANI_MAX_FILE_MB`](../reference/configuration#sani-max-file-mb) sets the size limit. [Deployment](../guide/deploy#files-domain) has the proxy configuration.
- Downloads from the files domain count as visits even from `curl` and `wget`, which is how people fetch files; resumed downloads, crawlers and previews don’t. See [Statistics](../guide/statistics#shares).
- The list can show just links, texts or files, and search finds file names and the first line of texts.
- New endpoints `POST /api/texts`, `POST /api/files` and `GET /api/links/{id}/text`; links have new fields `kind` and `content`, and `GET /api/links` takes a `kind` filter. See the [HTTP API](../reference/api#shares).
- Shared files live in `files/` in the data directory; `sani backup` reminds you to copy it.

### Breaking changes

- `GET /api/links` and the bulk endpoint now include texts and files, whose `url` is empty. Scripts that only expect short links should ask for `?kind=url`.
- `p` is a reserved slug now, as `/p/` holds the shares. A link you already have at `/p` keeps working, but no new one can take that slug.
- A JSON body over its size limit now gets `413 too_large` instead of `400 bad_json`.

### Upgrading

The database schema is upgraded on start. To share files, add a DNS record for the files domain, add it to your reverse proxy, raise the proxy’s request body limit and set `SANI_FILES_URL`; [Deployment](../guide/deploy#files-domain) shows each step. Back up `files/` along with `sani.db` from then on.

## v0.2.0

2026-10-01 · Bulk actions, and groundwork for 1.0. If you script against the API, read “Breaking changes” first.

### New

- **Bulk actions.** Check several links in the list and turn them on, off or delete them at once, with undo. Click “Select” above the list or press <kbd>X</kbd> to start; <kbd>Shift</kbd>-click checks a range. See [Everyday use](../guide/usage#bulk).
- A new endpoint, `POST /api/links/bulk`, changes up to 500 links at once; see the [HTTP API](../reference/api#bulk).

### Breaking changes

- `GET /api/tokens` now returns `{"items": [...]}`, like the list of links, so fields can be added later without breaking scripts. Scripts that read the response as an array should read its `items` instead.

### Documentation

- A new [Versioning](./versioning) page says what version numbers promise, and what’s different before 1.0.

## v0.1.0

2026-09-30 · The first public release.

### Redirects and statistics

- Redirect targets are cached in memory across 64 shards; unknown slugs are cached separately and bounded; concurrent misses for the same slug share one database query.
- Clicks are aggregated in memory and written to SQLite every 2 seconds in one transaction, with the remainder written at shutdown.
- Total and daily clicks, referring sites and the last visit. `HEAD` requests, prefetches, crawlers, link previews, command-line tools and clicks from the admin app don’t count.
- Every link can have an expiry, a visit limit and a redirect type (301, 302, 307, 308), and can be turned off.
- Slugs can use letters and digits of any language and ignore case; generated slugs avoid look-alike characters.
- Visitors’ query strings are passed on to destinations by default.
- The 404 and 410 pages follow the visitor’s language, English or Chinese.

### Admin app

- Paste or drop a link anywhere on the page to shorten it; the result is copied automatically.
- Page titles and site icons are fetched automatically.
- The list has search, three sort orders and a 14-day activity line; details show daily clicks, top referrers and a QR code (PNG, SVG).
- Everything works from the keyboard, and deleting can be undone.
- A bookmarklet, and the Android share menu once the app is added to the home screen.
- English and Chinese, light and dark themes, and a layout for phones.

### API and data

- A JSON API covering everything the admin app does, with API tokens.
- Export to JSON or CSV; import from Sani, Shlink, Sink and CSV files without overwriting existing slugs.

### Deployment and operations

- One statically linked binary with the admin app inside; a Docker image built `FROM scratch`, about 24 MB.
- Configuration through `SANI_*` environment variables, checked at startup.
- The first password requires the setup code from the log, or can be set with `SANI_PASSWORD`.
- `sani backup` for online backups, including to standard output; `sani passwd` to reset the password; `sani healthcheck` for container health checks.
- Example configurations for Docker Compose, systemd, Caddy and nginx.
- Images on GHCR for `linux/amd64`, `linux/arm64` and `linux/arm/v7`, and binaries for Linux, macOS, Windows and FreeBSD, with `SHA256SUMS` and build provenance.

### Security

- argon2id passwords; sessions and tokens stored as hashes; sign-in and setup rate-limited per client.
- Cross-site requests are refused, and the admin app runs under a strict Content Security Policy.
- Title and icon fetches only reach public addresses, checked after DNS resolution and again when connecting.

### Documentation

- An English and Chinese documentation site with a deployment config builder, a live demo and a performance chart.
- Settings, API, error codes, commands, reserved slugs and benchmark figures are checked against the source at build time.
