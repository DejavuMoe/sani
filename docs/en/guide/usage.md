# Everyday use

<p class="lead">Use Links, Text and Files to create content, then manage share URLs, tags and visits together. This guide explains everyday actions and their limits.</p>

## Shortening links

There are three ways to hand Sani a link:

- **Paste.** Press <kbd>Ctrl</kbd> <kbd>V</kbd> (<kbd>⌘</kbd> <kbd>V</kbd> on a Mac) anywhere on the page; there’s no need to click the input first. Pasting a sentence that contains a link works too: Sani picks the link out.
- **Drop.** Drag a link from another tab or app onto the page.
- **Type.** An address without a scheme, like `example.com/a`, gets `https://` added.

Then press <kbd>Enter</kbd>. The new short link is copied to your clipboard and appears at the top of the list.

The page title and icon are fetched in the background and usually show up within seconds; if that fails, the list shows the destination’s domain. To write a title yourself, open “More”. A title you write is never overwritten.

You can shorten the same URL as often as you like, and each time you get a new link. The bookmarklet and the share menu are the exception: if you shortened the page before, they hand you that link again.

## Slugs {#slugs}

Leave the slug empty and Sani makes one up. By default, generated URL slugs are 5 characters from the 31 in `23456789abcdefghjkmnpqrstuvwxyz`, which leaves out look-alikes such as 0 and o or 1, l and i, so they survive being read aloud. When random slugs start colliding with existing ones, new ones grow by a character. Settings controls the URL length (3–32) and look-alike exclusion; an explicit [`SANI_SLUG_LENGTH`](../reference/configuration#sani-slug-length) takes priority and locks the URL length. Shares have independent length settings, described below.

When you pick a slug yourself, the field tells you as you type whether it’s free. The rules:

- letters and digits of any language, such as `简历`, `café` or `2026`;
- after the first character, also `-`, `_` and `.`, but no `.` at the end;
- at most 64 characters;
- case doesn’t matter: `/GitHub` and `/github` are the same link;
- these are used by Sani itself and can’t be taken: `admin`, `api`, `p`, `rest`, `healthz`, `robots.txt`, `favicon.ico`, `favicon.svg`, `apple-touch-icon.png`.

## Link options

Expiry, visit limit and access password sit below the input, next to the submit button; title and redirect type are under “More”. Set them when creating a link or any time later:

| Option | What it does |
|---|---|
| Expiry | Never, or after 1 hour, 1 day, 7 days or 30 days, or at a time you pick. The menu shows the moment each duration comes to; it counts from when you create or save the link. Afterwards visitors see a “no longer available” page. |
| Visit limit | How many visits the link allows. When creating, 1, 10 and 100 are one click away, or type your own. Only visits that count toward the statistics use it up; see [Statistics](./statistics#visit-limits). |
| Password | Opens with a fresh six-character code; press Enter to use it, or type 4 to 64 characters of your own. Visitors enter it first; comparison ignores ASCII letter case and surrounding whitespace. It lasts as long as the link, and you can show or copy it in the details, or change or clear it in the editor. After creating, the clipboard holds the link and its password. |
| Redirect | **Temporary** (302, the default): you can change the destination any time, and every visit goes through Sani.<br>**Permanent** (301): without expiry or a visit limit, browsers can cache it for a day; repeat visits skip Sani, so they aren’t counted and see changes only later. All redirect types disallow caching when expiry or a visit limit is set. The API also offers 307 and 308. |
| Turned off | Visitors see a “no longer available” page until you turn the link back on. |

Custom expiry opens in a popover that starts from the end of the chosen duration: pick a day or type the date, and the calendar turns to it. A dot marks today, and past days can’t be picked. From the keyboard, arrow keys move by day or week, Home and End go to the ends of the week, <kbd>PageUp</kbd> and <kbd>PageDown</kbd> change the month (with <kbd>Shift</kbd>, the year), Space picks a day and Enter picks and applies it. Type the time or choose hours and minutes from the clock button beside it (arrow keys, Home and End navigate within columns, <kbd>Tab</kbd> moves directly to “Done”, and <kbd>Shift</kbd>+<kbd>Tab</kbd> returns). The popover stays within short viewports. Nothing changes until you choose “Apply date and time”; clicking “Cancel”, pressing <kbd>Esc</kbd> or clicking outside keeps the previous setting. The time uses the device time zone; the line under the fields says how far off it is and the zone’s offset. Invalid and past times are rejected, and the message says which it was.

Typed values are read generously: dates as `2026/1/5`, `2026.1.5`, `2026年1月5日` or `20260105`, times as `9:30`, `9.30`, `930` or `21点`, with full-width digits too, and the fields tidy them to the standard form when you leave them. Visit limits accept thousands separators such as `1,000`. A format problem never interrupts typing: it shows after a short pause or when you leave the field, and clears the moment the value is fixed. Slug format hints work the same way, though an invalid slug can never be submitted.

The Shorten and Share buttons show their Enter shortcut as a key badge (hidden on touch and narrow screens). The link and share composers share identical field heights, focus and invalid rings, and button insets; long placeholders truncate cleanly with an ellipsis on narrow viewports. Tooltips also work on keyboard focus and close on <kbd>Esc</kbd> or when another popover opens.

## Grouping with tags {#tags}

Choose existing tags or create one by name when creating a URL, text or file link. Each item supports up to 5 tags. Names allow up to 24 Unicode code points, are trimmed and NFC-normalized, and are matched case-insensitively. New tags offer 12 preset colors, app-styled RGB sliders, and HEX/RGB/HSL input support; the default is blue. Each instance supports up to 1,000 tags.

Open a link's details and choose Edit to change its tags. Saving applies assignments; canceling keeps the previous grouping. Creating a tag saves it to the catalog immediately, so it remains available even if you later cancel the link edit.

Filter by one tag or Untagged alongside search and type filters. Tag counts include all non-deleted links, including disabled and expired links, and do not change with filters. A successful creation clears filters to show the new link. Tags have their own column on desktop and appear under the destination on phones. Creation time appears only in details; sorting by Newest and Last visited remains available.

Tags are private to administrators. Undoing deletion restores assignments. Tag names and colors are also kept in [link exports](./import-export).

Use **Manage tags** above the list or inside the tag picker to search the catalog, show unused tags, edit names/colors globally, or delete a tag. Removing a badge in an item editor only changes that item. Deleting a tag removes all its associations, including those on soft-deleted items, but keeps the content and other tags; it cannot be undone. The confirmation count includes URL links, text and files, including disabled/expired items. The active tag filter is removed after deletion; search and type filters remain. **More tags** keeps a large catalog searchable without filling the toolbar.

Leaving an item editor with unsaved changes (such as pressing <kbd>Esc</kbd> or navigating away) prompts to keep editing, discard, or save and leave; clicking the editor's “Cancel” button discards changes immediately without prompting. A failed save retains the draft. Submitting a new item locks the corresponding form fields, while in-progress file uploads can still be cancelled. Signing out resets the list and clears drafts. Refreshing with the same query preserves loaded pages and selection, whereas changing filters clears selection. Failed query results cannot be operated on; pagination errors keep previously loaded items accessible with a retry action.

## Editing and deleting

- **Edit.** Select a link and press <kbd>E</kbd> (or open details and choose “Edit”) to change its destination, slug, title, tags or options. Press <kbd>Ctrl</kbd> <kbd>Enter</kbd> (<kbd>⌘</kbd> <kbd>Enter</kbd> on a Mac) or click “Save” to commit changes. Clicking “Cancel” discards edits immediately and exits; pressing <kbd>Esc</kbd> prompts before leaving if there are unsaved changes. The next request reaching Sani uses the updated settings; browsers may keep using a cached permanent redirect.
- **Renaming a slug.** The old slug stops working as soon as you save.
- **Changing the destination.** If the title was fetched automatically, the new destination’s title is fetched.
- **Delete.** Press <kbd>Del</kbd> (<kbd>⌘</kbd> <kbd>⌫</kbd> on a Mac). There’s no confirmation dialog: the item leaves the list at once and the notification offers undo instead. While it shows, <kbd>Ctrl</kbd> <kbd>Z</kbd> (<kbd>⌘</kbd> <kbd>Z</kbd> on a Mac) outside a text field undoes it too. The notification waits while the pointer or keyboard focus is on it, or while the tab is in the background. If the deletion fails (the network drops, say), the item returns to its place and the same notification shows why. Background maintenance purges records and statistics deleted more than an hour ago, then reclaims files asynchronously. Reusing a slug removes the old record early. See [share cleanup](./operations#share-cleanup).
- **Reusing a slug.** A deleted link’s slug is free for a new link right away. Once a new link takes it, the old one can no longer be restored.

## Several links at once {#bulk}

Click “Select” above the list, or press <kbd>X</kbd> on a selected row, to enter selection mode. A click on a row then checks it; <kbd>Shift</kbd>-click another row to check everything in between, and the box at the left of the action bar checks every loaded item.

With items checked, the action bar turns them on or off, or deletes them, up to 500 at a time. Deleting offers undo, as usual. Press <kbd>Esc</kbd> or click “Done” to leave selection mode.

Search first and then check everything to handle a group of related links at once, such as turning off all the links of a campaign. Changing the search or the sort clears the checks, so nothing out of sight gets changed.

## Texts and files {#shares}

Besides links, Sani shares a piece of text or a file. Switch to the Text or File tab above the link box, or start from anywhere on the page:

- **Paste text.** Pasting text with several lines, or a line that isn’t a link, opens it in the Text tab. A link on its own is shortened as usual.
- **Paste or drop a file.** It lands in the File tab, ready to upload. Files up to 99 MB by default; [`SANI_MAX_FILE_MB`](../reference/configuration#sani-max-file-mb) changes that. Files over 25 MB automatically upload in chunks (up to 25,000,000 bytes per chunk).

A text is **plain text**, shown as running text that wraps, or **code**, shown monospace with line numbers and never wrapped. Texts are limited to 1 MiB. Nothing is rendered: Markdown and HTML show as written.

Press <kbd>Ctrl</kbd> <kbd>Enter</kbd> (<kbd>⌘</kbd> <kbd>Enter</kbd> on a Mac) or click “Share”; for a file, the bar shows the upload’s progress and can cancel it. The address, such as `s.example.com/p/k3m9x2qv7h`, is copied as with a link. Expiry, the visit limit and the off switch work the same way. A limit of 1 means one counted visit, not automatic destruction of the content. Expired content remains until manually deleted and processed by [background cleanup](./operations#share-cleanup).

On new installations, generated text/code and file share slugs each default to 10 characters. Set each independently from 3 to 32 in Settings → Creation defaults; lengths exclude `/p/`. Explicit [`SANI_TEXT_SLUG_LENGTH` and `SANI_FILE_SLUG_LENGTH`](../reference/configuration#sani-text-slug-length) values each lock only their own field; values saved in Settings survive restarts. Shares always exclude look-alikes such as 0/o and 1/l/i, regardless of the URL character setting. Values below 10 can be saved and used without a hidden minimum of 10. Settings warns that shorter slugs are easier to guess. Shares have no public listing. Anyone with the address can open a valid share unless an access password is set; password verification is described below. You can still pick a slug yourself.

On an existing instance’s initial upgrade, missing share-length settings are saved as `max(10, legacy effective URL slug length)`: an old URL length of 12 still generates 12-character share slugs. Later URL-length edits no longer affect text or file shares. Existing and manually chosen slugs, collision retries and automatic growth stay unchanged.

Visitors open the address and see a page with the text, a Copy button and, if you set up a [files domain](./deploy#files-domain), Raw and Download buttons. A file’s page shows its name, type, size and SHA-256, and a Download button. The bytes always come from the files domain, never from your short domain, so a file can’t pose as a page of your site; that’s why sharing files needs one.

In the list, texts and files show `/p/` before the slug and an icon instead of a site icon. Their details show the text, or the file’s name and SHA-256, with “Copy text” or “Copy download link”. The admin app has no download button: a download from it would use up a visit. To edit a text, press <kbd>E</kbd>; a file can’t be replaced, so share a new one.

## Finding and sorting

Search matches slugs, titles, destinations, file names and the first line of texts; press <kbd>/</kbd> to start typing. Pasting a full short link finds that link. Next to it, “All types” narrows the list to links, texts or files.

The list sorts by “Newest”, “Most visits” or “Last visited”.

The search, type, tag and sort are kept in the address bar (for example `/admin/?q=docs&kind=text&sort=clicks`), so a reload, a bookmark, a link sent to another admin or the browser’s Back button brings back the same view; returning from Settings also restores the scroll position. When a search finds nothing, one click clears the search or the type, and a search that is itself a web address can be shortened directly.

## Command palette {#palette}

Press <kbd>Ctrl</kbd> <kbd>K</kbd> (<kbd>⌘</kbd> <kbd>K</kbd> on a Mac), or click the command button in the header, to open the command palette. Commands match in English or Chinese, by initials or fragments (`dk` or “dark” both find “Theme: Dark”):

- **Create**: a new short link, text or file share;
- **List**: change the type, sort or tag filter, clear filters, start selecting, manage tags;
- **Go to**: the list, Settings, or a section of Settings such as “API tokens”;
- **Preferences**: theme and interface language, with the current choice checked;
- **Items**: type part of a slug, title or address to open a loaded item;
- **Your input**: paste a web address to shorten it, or search the list for any other text.

Use <kbd>↑</kbd> <kbd>↓</kbd> to choose, <kbd>Enter</kbd> to run and <kbd>Esc</kbd> to close. Recently run commands come first, and commands with their own shortcut show it on the right.

## Link details

Click a row, or select it and press <kbd>Enter</kbd>, to open its details:

- total visits, visits today, the last visit and the creation date, plus how much of the expiry and visit limit is used;
- daily visits for the last 7, 30 or 90 days;
- the top referring sites;
- a QR code, downloadable as PNG or SVG;
- edit, turn off, delete and “Refetch title”.

## Keyboard shortcuts {#keyboard}

Press <kbd>?</kbd> in the admin app to see them any time.

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd> <kbd>K</kbd> / <kbd>⌘</kbd> <kbd>K</kbd> | Open the [command palette](#palette) |
| <kbd>N</kbd> | Focus the current creation form |
| <kbd>Ctrl</kbd> <kbd>V</kbd> / <kbd>⌘</kbd> <kbd>V</kbd> | Paste a link, text or file anywhere |
| <kbd>/</kbd> | Search |
| <kbd>J</kbd> / <kbd>K</kbd>, or <kbd>↓</kbd> / <kbd>↑</kbd> | Move the selection |
| <kbd>Enter</kbd> | Open or close details |
| <kbd>C</kbd> | Copy the share URL |
| <kbd>E</kbd> | Edit the selected item |
| <kbd>Ctrl</kbd> <kbd>Enter</kbd> / <kbd>⌘</kbd> <kbd>Enter</kbd> | Save changes or submit creation |
| <kbd>Del</kbd> / <kbd>⌘</kbd> <kbd>⌫</kbd> | Delete, with undo; with links checked, deletes all of them |
| <kbd>Ctrl</kbd> <kbd>Z</kbd> / <kbd>⌘</kbd> <kbd>Z</kbd> | Undo the last deletion while its notification shows (text fields keep their own undo) |
| <kbd>X</kbd> | Check or uncheck, for [bulk actions](#bulk) |
| <kbd>Esc</kbd> | Close details, leave selection mode or clear search (prompts if an editor has unsaved changes) |
| <kbd>?</kbd> | Show shortcuts |

## Bookmarklet

In Settings → Shortcuts, drag the “Shorten this page” button to your bookmarks bar. Clicking it on any page opens a small window with the URL and title filled in. Review them, then click “Shorten” to create and copy the link, with a QR code next to it. If you shortened the page before, you get that link again. Opening the window alone never creates a link.

## On your phone

Open the admin app in your phone’s browser and add it to your home screen: Sani then sits among your apps. On Android it also shows up in other apps’ Share menu. Sharing to Sani fills in the URL and title for review. Click “Shorten” to create the link and show its copy button and QR code.

## From scripts

Create a token in Settings → API tokens, then call the [HTTP API](../reference/api) from scripts, Shortcuts or browser extensions:

```sh
curl https://s.example.com/api/admin/v1/links \
  -H "Authorization: Bearer sani_…" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/some/long/path"}'
```

A token has full access and keeps working after a password change. It’s shown only once, when you create it; revoke tokens you no longer use.

## What visitors see

- **The redirect.** Visitors go straight to the destination, with no page in between.
- **Query strings.** A visitor’s query string is added to the destination, as in `s.example.com/gh?utm_source=x`. Turn this off with [`SANI_FORWARD_QUERY`](../reference/configuration#sani-forward-query).
- **Forgiving addresses.** A trailing `/` or different capitalization still redirects.
- **Texts and files.** They open at `/p/{slug}` on a page in the visitor’s language; `/{slug}` without the `/p/` doesn’t find them.
- **Access passwords.** A link, text or file with a password first shows a page asking for it, with nothing on it but the short address. Short links ask on every visit; texts and files stay open in that browser for 12 hours. Five wrong passwords from one visitor within a minute make them wait. Details are in the [API reference](../reference/api#access-password).
- **Error pages.** Unknown slugs get a 404 page, and expired, turned off or used-up links a 410 page, in English or Chinese depending on the visitor’s browser, and marked so search engines don’t index them.

## Creation defaults and settings

In Settings → Creation defaults, you can customize general creation preferences:

- URL, text/code, and file slug lengths can be configured independently from 3 to 32 characters. Explicit environment variables take precedence over saved settings.
- URL slugs can toggle exclusion of ambiguous look-alike characters (0/o, 1/l/i). Share slugs always exclude look-alikes.
- Configure the whole-file upload size limit (default 99 MB). Files over 25 MB automatically upload in chunks; keep the page open to retry incomplete chunks, or cancel to abort. Reloading the page does not resume an upload.

## Page metadata and proxies

In Settings → Page metadata, enable fetching and choose Direct, HTTP(S) or SOCKS5:

- Enter the proxy host, port and optional authentication in the admin app. The HTTPS toggle encrypts the hop to an HTTP(S) proxy; SOCKS5 does not provide that encryption. There is no built-in public commercial relay.
- “Test connection” checks the current form parameters; new requests use the proxy only after clicking Save. Failures never fall back to direct connections, preventing accidental leaks. With fetching off, titles can still be entered manually.
- Saved passwords are never displayed in the UI. You can replace a password or turn authentication off and save to clear stored credentials. Changing the proxy scheme, host, port or username requires re-entering the password.
- Environment-locked settings are read-only; see [configuration](../reference/configuration#sani-meta-proxy) for precedence and credential storage rules.
