# Suno Collab Catalog

Browse, filter and track [Suno](https://suno.com) Community Collabs in one
tidy list — favorites with notes, waiting-for-decision tracking, deadlines,
bounties, and a copy-ready briefing for working on a collab with an AI chat.

No account, no server, no tracking. The catalog page is a single static HTML
file; your data lives in your browser's local storage and never leaves your
device.

> Unofficial fan tool. Not affiliated with Suno.

## How it works

Suno's collab corner has no usable overview, so this tool works in two steps:

1. A small Tampermonkey userscript exports the collab list from Suno as a
   JSON file (all open collabs, plus the ones you submitted to).
2. You drop that JSON file onto the catalog page. It renders the list and
   remembers your favorites, notes and marks between visits and re-imports.

## Setup

### 1. Install the userscript

1. Install the [Tampermonkey](https://www.tampermonkey.net/) extension for
   your browser.
2. On the catalog page, press **🚀 Get the export userscript** — Tampermonkey
   will offer to install it. Alternatively, open `suno-collab-export.user.js`
   from this repository (on GitHub: click the file, then **Raw**), or create
   a new script in Tampermonkey and paste the file's contents.
3. Important: in the script's settings, set it to run at **document start**
   (Tampermonkey: script settings → "Run at" → `document-start`). If the
   panel ever disappears on Suno, check this setting first.

### 2. Export from Suno

1. Log in on Suno and open
   [suno.com/community-collab](https://suno.com/community-collab)
   (direct link — the collab corner is hard to find in the mobile view).
2. In the 🧀 panel, press **🚀 Export Data**.
   A JSON file downloads with all open collabs plus your submitted ones.

### 3. Import into the catalog

Open the catalog page (`index.html`, or the GitHub Pages URL of this repo)
and drop the JSON file onto it, or use **⬆️ Import export**. Re-import any
time to refresh deadlines and statuses — favorites, notes and marks survive.

## Using the catalog

- **Search** (title, @handle, request text, your notes) and **sorting**
  (Deadline / Bounty / Submissions / Newest, ascending or descending) are
  always visible.
- **Advanced** holds the filters: Show (All / ⭐ Favorites / ⏳ Waiting /
  ✓ Done) and Bounty (Any / With bounty / Free only) are single-choice
  groups — tap again to reset. **Mine only** and **Hide expired** combine
  freely.
- Enter **your Suno handle(s)** under Advanced (comma-separated if you have
  more than one account) so "Mine only" and the "Mine" badge know who you
  are. Nothing is hard-wired; the handles are stored only in your browser.
- **⭐ Save** puts a collab on your to-do list. Open **Details**, write a
  **⭐ Favorite note**, press **Save**. The note shows on the card, is
  searchable, and is included in the briefing.
- **📋 Collab** opens the collab page, **▶ Original** the original song,
  **✨ Remix** starts a remix on Suno.
- **⧉ Copy briefing** copies a ready-made English briefing for an AI chat:
  title, creator, bounty, deadlines, links, the creator's asks, your note —
  plus ground rules (no Suno access without your explicit okay;
  generating/submitting only after your approval, including listening first).
- **✓ Done** is two-stage for collabs you submitted to: first press =
  ⏳ Waiting for the creator's decision, second press = ✓ Done. Done
  removes the collab from your favorites (the note is kept).
- **Text only** badge: a brief for a brand-new song — there is no original
  track to remix.
- The header shows the highest open bounty and how many collabs expire in
  the next 24 hours.

## Your data

Everything is stored locally in your browser (`localStorage`): the imported
catalog, your favorites/notes/marks, and your handle(s). Nothing is uploaded
anywhere. The catalog page makes no network requests of its own; cover
images load from Suno's CDN, and the buttons link to suno.com.

To move your marks to another browser, use **⬇️ Backup marks** /
**⬆️ Restore marks** under Advanced.

Clearing your browser's site data deletes the catalog and your marks, so
keep a backup if they matter to you.

## The userscript's extra tool

The bundled userscript (`suno-collab-export.user.js`, v0.9.9) contains one
more helper in the same 🧀 panel:

- **🧀 Copy Song** — on a song page, copy style prompt + lyrics (or lyrics
  only).

The panel also has a **🔗 Open Community Projects** shortcut, active on any
Suno page. Sections grey out outside their area instead of hiding.

## Running it yourself

`index.html` is self-contained (no build step, no CDN). Open it from disk,
or serve the folder with any static host. For GitHub Pages: push this
folder to a repository and enable Pages for the branch in the repo settings.

## License

MIT — see [LICENSE](LICENSE).
