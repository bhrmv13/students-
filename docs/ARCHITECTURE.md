# Architecture

## Layout

```
index.html            the whole app: markup, styles, behaviour
data/*.json           content, one file per table   → docs/SCHEMA.md
assets/brand/         crest + lion artwork, SU vector
storage/              buckets for user-generated files (empty; mirrors Supabase Storage)
docs/                 this file + SCHEMA.md
```

`index.html` holds only functional code. Content and artwork live outside it, which is why the file
shrank by roughly a third even as features were added.

## How a page renders

```
bootstrap()
  └─ loadData()
       ├─ fetch data/*.json         (20 tables, in parallel)
       ├─ fetch assets/brand/*.svg  (crest, both themes)
       └─ assembleViews()           join tables → the shapes render code expects
  └─ render*() for each collection, then the existing init calls
```

`assembleViews()` is the seam that matters. The JSON files are *normalized* (separate
`clubs` / `club_posts` / `club_team` tables, `conversations` / `messages`), but render code wants
them *joined* (`clubsData[slug].posts`). Doing that join in one place means:

- the files on disk already look like database tables, and
- swapping static files for a live backend touches exactly one function.

To move to Supabase, replace `fetchTable()` with a client query. `assembleViews()` and everything
downstream stays as-is.

```js
// today
async function fetchTable(name){
  const res = await fetch('data/' + name + '.json');
  return res.json();
}

// with Supabase — same shapes out, so nothing else changes
async function fetchTable(name){
  const { data, error } = await supabase.from(name).select('*');
  if (error) throw error;
  return data;
}
```

## Why it must be served over HTTP

Splitting content out of the HTML means the app `fetch()`es at startup, and browsers block
`fetch()` from `file://`. Opening a downloaded copy by double-clicking shows the login screen with a
clear message rather than a blank page — the fix is to serve it (GitHub Pages does), not to open the
file directly.

This was a deliberate trade: single-file portability in exchange for a real data layer. It also
sidesteps the iOS Quick Look problem, where a previewed local file never runs JavaScript at all.

## Data-driven rendering

Every repeating, filterable collection renders from its table — clubs, marketplace, media, chat
list and threads, library, therapists, calendar events, journal announcements, Lost & Found,
vacancies, and the Students' Union team, elections and tickets.

A few page-specific blocks are still markup, and deliberately so: the Calendar's three
club-schedule cards, the Journal's Lifestyle tab, and the Volunteers Club's communities and
fundraising lists. None of them is filtered or reused, each is written once for the page it sits
on, and none has a table in `SCHEMA.md`. They are the next candidates if those pages grow.

Per-item behaviour that used to justify keeping markup is encoded as data instead of an
action-dispatch format. A calendar event carries either a `detail` string (opens a modal) or a
`link_page`/`link_tab` pair (navigates); the renderer picks. A journal post carries an optional
`visual` object and an author link that is either a page or a chat key. Where content is trusted
seed copy with inline emphasis, `body_html` is set with `innerHTML`; everything user-written goes
through `textContent`.

Bespoke page furniture — the About prose, the Journal's radio player and quiz, form panels — stays
as markup for the same reason.

## Filters

Every filter bar follows one pattern:

```js
let xFilter = 'all';
function filterX(value, btn){        // sets state + active pill
  xFilter = value;
  /* … clear siblings, mark btn active … */
  applyXFilter();
}
function applyXFilter(){             // single source of truth for visibility
  applyCollectionFilter(container, itemSelector, matchFn, emptyMessage);
}
```

`applyCollectionFilter()` also manages the empty state, so a category with no matches says so
instead of showing a blank panel. Anything created at runtime (a new listing, upload, report or
event) sets the same attribute and re-runs its `apply*Filter()`, so new items never get orphaned
behind an active filter.

## State and persistence

Everything except the theme is in-memory and resets on reload — there is no backend yet, so a
posted announcement or bought ticket lives until refresh. Theme preference is the one exception and
persists in `localStorage`, because it is a device preference rather than app data.

`CAL_EVENT_DAYS`, `chatCustomizations`, `therBookedDays` and friends are session state of the kind
that becomes real tables once auth exists.

## Fixed "today"

The prototype pins today to **2026-06-12** (`config.app.today`). Calendar dots, therapist
availability and the birthday notification all key off it, so the demo looks alive without seeded
dates drifting out of range. Real data would use `timestamptz` and compare against `now()`.
