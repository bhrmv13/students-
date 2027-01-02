# Architecture

## Layout

```
index.html            student sign-in
staff.html            staff sign-in — a separate door, at its own link
app.html              student portal (markup only)
org.html              organisation console — the mirror side, one page for every org
assets/css/app.css    each page's layout, and the styles of Messages
assets/css/look.css   the look: text sizes, colours, buttons, tabs, cards; loaded after app.css
assets/js/core.js     shared runtime: data access, theme, modal, session
assets/js/devices.js  signed-in devices, and the proof that goes with the sign-in token
assets/js/login.js    student sign-in behaviour
assets/js/staff.js    staff sign-in behaviour
assets/js/app.js      student portal behaviour
assets/js/menu.js     the bar at the bottom of a phone, and whether the page list is open on a computer
assets/js/messenger.js  the Messages page, and the support chats on other pages
assets/js/people.js   profiles other people see, avatar photos, friends
server/               messenger server (Cloudflare Worker), optional
assets/js/org.js      org console behaviour
assets/js/lists.js    "Student page" in the consoles: the lists an office keeps
assets/js/clubs.js    the clubs coordinator's part of the org console
data/*.json           content, one file per table   → docs/SCHEMA.md
assets/brand/         crest + lion artwork, SU vector
storage/              buckets for user-generated files (empty; mirrors Supabase Storage)
docs/                 this file + SCHEMA.md
```

## Two pages, and the guard

Sign-in is a real page, not an overlay. `index.html` contains no portal markup at all — roughly
10 KB against the portal's 135 KB — so there is nothing to reveal by editing styles in devtools.

```
index.html ── BMU ID + password ─────> app.html   (your own portal)
  aBBCCCC, students only                    │
                                            └─ account menu / Moderate
                                                  └─ authenticator ─> org.html
staff.html ─ staff ID + password ──────────────────────────────────> org.html
  no imposed shape, staff only                         (straight in, no code)
```

**Two doors, standing apart.** A student signs in at `index.html` with the university's own
`aBBCCCC` — degree letter, two-digit generation, four-digit student number — enforced as you type.
Staff sign in at `staff.html`. There is **no link between the two pages in either direction**: you
reach the staff door because you were told where it is, which is how a staff entrance should work.

The staff login is deliberately basic. `aBBCCCC` is a *student* rule, so nothing is imposed on the
shape of a staff identifier — only that it is not blank. It also goes **straight through**: identifier, password, console.
No authenticator step, and no student portal on the way, because staff do not have one. Only a staff
member holding more than one position is asked which console they want.

Each door resolves only its own population — `studentAccountFor()` matches on `bmu_id`, which only
students have; `staffAccountFor()` matches staff by their internal `id` — so neither page can be used
to discover whether an account exists on the other side.

**Consoles are never a destination a student types their way to.** They open from inside the portal —
by the account menu in the header, which is also in every console, or by the *Moderate* control that
appears on a page when you hold a position in the organisation running it. Both ask for the password (the
authenticator code in demo mode) only when 30 minutes have passed since it was typed or a console was
opened. That guards a screen left unattended; what a person may do is decided by the server. An organisation has
no login of its own: a club is not something you sign in *as*, it is something a signed-in person
opens.

Guards run both ways: a student session opening `org.html` is returned to `app.html`, and an org
session opening `app.html` is returned to its console.

No session exists until every step it reaches has passed, and a session naming anyone who is not a
valid BMU ID is refused by `getSession()` and cleared. What each access level may do is in
[SCHEMA.md](SCHEMA.md) and decided by `server/src/roles.js`; a new organisation goes there as well as in
`data/orgs.json`, and a test compares the two.

`app.html` runs its guard in `<head>`, before any markup parses:

```html
<script>
  if(!sessionStorage.getItem('bmuSession')){
    if(location.hash) sessionStorage.setItem('bmuGoTo',location.hash.slice(1));
    location.replace('index.html');
  }
</script>
```

**In demo mode this is a page boundary, not a security boundary** (for the real one, see *The server* below). The session flag lives in `sessionStorage`, so
anyone who wants to can set it by hand and open `app.html` directly. Nothing here is secret — the
demo credential is printed on the sign-in page — and a static site cannot enforce more than this.
Real enforcement is the server's: without a valid token it returns no private data at all, so a
forged flag opens an empty page and is sent back to sign-in.

The session is `sessionStorage`, so each tab has its own and closing it signs you out. With the server on, *Keep me
signed in* (never ticked beforehand, so a device is remembered only when its owner asks) also puts a copy in `localStorage`; `keep.js` brings it into a new tab
before the guard runs. Signing out removes it, and the server ends every sign-in after 7 days.

With an *app lock* (`lock.js`, optional) that copy is encrypted instead, and `keep.js` sends the person to `unlock.html`
when there is no session or they were away for 2 minutes. The PIN, or the device's own lock through a passkey, decrypts
it. Locking also removes the token from the tab. A short PIN protects against somebody holding the phone, not against an
expert with a copy of its storage.

## The server

`server/` is one Cloudflare Worker with one database. `config.app.messenger_url` names it; while that is empty,
everything runs in demo mode as described above.

- **Private tables** (`PRIVATE_TABLES` in `core.js`, the same list as `server/src/private.js`) are fetched from the
  server by `fetchTable()`, never from `data/`. `visibleTo()` picks the rows for each person. A new table that names
  people belongs in both lists; the tests check that they match.
- **Signing in** happens on the server, with one password for the portal, the consoles and the messenger. The first
  time, a person uses a join code and chooses that password. Opening a console asks for it again, in place of the
  demo's fixed code.
- **The token** in `sessionStorage` is the proof. `bmuSession` only says which page to draw; if it names anyone but
  the token's owner, the page signs out.
- **The device key.** At sign-in the browser makes a key pair whose private half cannot be read out, not even by the
  portal's own code (`devices.js`, in IndexedDB). The server ties the session to it. Every request then sends
  `token.nonce.signature`, where the nonce is a time sealed by the server and good for 20 minutes, so a token copied to
  another device opens nothing. Harmful code can still act while it runs in the open page. A browser that cannot keep
  such a key, and sessions from before v1.1.5.0, use the plain token.
- **Signed-in devices** (Settings, and the account menu in the consoles) lists the sessions, one row per browser, and
  ends one or all of them.
- **Content security policy.** A `<meta>` tag at the top of each page names the only addresses it may talk to. A new
  outside address, or a new server address in `config.json`, must be added there on every page. Inline scripts are
  still allowed, because the pages use `onclick` throughout.
- **The clubs office's spreadsheet** is kept on the server, readable by that office only.

## How a page renders

The sign-in page loads only what it needs — the demo credential from `config.json` and the crest —
rather than the whole dataset. The portal loads everything, and only once you are through the door:

```
app.html · bootstrap()
  └─ loadData()
       ├─ fetch data/*.json         (every table in DATA_TABLES, in parallel)
       ├─ fetch assets/brand/*.svg  (crest, both themes)
       └─ assembleViews()           join tables → the shapes render code expects
  └─ render*() for each collection, then the init calls, landing on the Journal
```

Nothing about the portal is fetched, parsed or rendered until sign-in succeeds.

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

## New versions

GitHub Pages lets a browser reuse a saved file for ten minutes. A new page could therefore run with the previous
`app.css` or script. Every page loads its files with `useFiles('core.js','app.js')`, defined in its head. It adds the time
the page was published to each address, so each update has new addresses and there is no number to raise. A new page
needs the same function. `.github/workflows/pages.yml` fails when a page has a plain tag for a file in `assets/css` or
`assets/js`.

## Data-driven rendering

Every repeating, filterable collection renders from its table — clubs, marketplace, media, chat
list and threads, library, wellbeing appointment times, calendar events, journal announcements, Lost & Found,
vacancies, the Students' Union team/elections/tickets, the Study & Revise page
(materials, flashcard decks + cards, quizzes + questions, practice exams, podcasts, revision
sessions, revision requests, lecturers, and the Jeopardy clues and rooms), the Sports Centre's
bookable facilities, the Movie Club's screening ballot, and the Journal's article feed — issues, campus news, lifestyle and studies all
render from `journal_articles` through one card, which is what keeps the feed visually uniform.

A few page-specific blocks are still markup, and deliberately so: the Calendar's three
club-schedule cards and the Volunteers Club's communities and fundraising lists. Neither is filtered
or reused, each is written once for the page it sits on, and neither has a table in `SCHEMA.md`. They are the next candidates if those pages grow.

Per-item behaviour that used to justify keeping markup is encoded as data instead of an
action-dispatch format. A calendar event carries either a `detail` string (opens a modal) or a
`link_page`/`link_tab` pair (navigates); the renderer picks. A journal post carries an optional
`visual` object and an author link that is either a page or a chat key. Where content is trusted
seed copy with inline emphasis, `body_html` is set with `innerHTML`; everything user-written goes
through `textContent`, or through one of two helpers in `core.js` when it is built into a string:
`escapeHtml(v)` inside markup or an attribute, and `jsArg(v)` for an argument of an inline handler
(`onclick="openClub('+jsArg(id)+')"`).

Bespoke page furniture — the About prose, the Journal's radio player and quiz, form panels — stays
as markup for the same reason.

## Food, and the first console that changes something

The Canteen and Cafeteria are the first organisations whose console operates a surface students see.
Both write through the shared settings below, so publishing a week or pulling a dish in `org.html` shows up in
`app.html` for everyone. Every read falls back to the row in `data/`.

The clubs coordinator's console (`clubs.js`, org `clubs`) lays its changes over `clubs.json` the same way. The
coordinator's spreadsheet is unzipped and read in the browser, and kept on the server for that office only. `data/club_tracker.json` and `data/club_sessions.json` are the
public copy: **never add names, notes or private invite links to them.** "Last 30 days" there uses the
real date, because the log is real, unlike the rest of the demo.

On the Food page `accounts.residence` decides
whether the residents' weekly sheet is shown at all. It is a visibility rule rather than a gate —
the Canteen counter is open to everyone and the page says so beside it.

## Messenger

`messenger.js` sends the same small messages (`send`, `edit`, `react`, `group`, …) to one of two places and
handles the answers in one function, `receive()`:

- **the server** in `server/`, over a WebSocket, when `config.app.messenger_url` is set;
- **this browser** (`localStorage.bmuMessages`, with files in IndexedDB `bmuFiles`) when it is not.

On a phone (768px and below) an open chat is `position:fixed` over the whole page and is one step in the browser's
history (`history.state.chat`), so Back closes it. `fitPhoneChat()` follows `visualViewport`, because the keyboard covers
the page without resizing it.

The same screen runs in two pages. `initMessenger(who)` draws a student's chats in `app.html`;
`initMessenger(who, desk)` draws a desk's student chats in `org.html`, for any organisation that a support
conversation names in `desk_org`.

Files are sent before the message that names them, and the server ties the two together. A file is only ever
shown as a picture if its type is one of four photo types; anything else is a download.

The server is one Durable Object with a SQLite database, so messages have a single order. It checks
membership on every request and knows students only by BMU ID; names and avatars come from `data/`.
The example threads in `data/messages.json`
are drawn above real messages and never sent.

## The class timetable

BMU publishes it at bmutimetable.edupage.org, without a sign-in. A browser may not read that from another site, so
`server/src/timetable.js` does: at most every 15 minutes, and only when somebody opens the calendar. It keeps one copy
in the database, and serves that copy when EduPage does not answer. Groups are matched by name, so `people.group_code`
must be spelled as on EduPage, such as `2AF3`. Changes that BMU only announces, and does not put on EduPage, are not here.

`no_classes` in `data/config.json` lists the dates when the weekly timetable does not apply. Add each break there.

## Who the portal is showing

`app.html` contains no student. `buildMe()` turns the session's `account_id` into `ME` — account,
directory row, optional `profiles` row, positions, clubs and friends — and everything personal reads
that: sidebar, profile, messages, leaderboard, notifications, CV builder, timetable, map and loans.

Two rules keep it honest. There is no default person: a session that matches no account goes back to
sign-in. And a missing value stays missing: the page shows an empty state, never another student's data.

What people say about themselves (role, bio, photo, cover) and who their friends are live on the server.
`people.js` shows them. Any avatar that names its person with `faceAttr(id)` gets their photo laid over the
initials, also when it arrives or changes later. Pictures are cut and made small in the browser before they are sent.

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

## Addresses

Each portal page has an address: `app.html#clubs`, `app.html#club/media`. `showPage()` writes it, so Back, Forward,
reload and bookmarks work, and `openRoute()` reads it. A link opened while signed out is kept in `bmuGoTo` and followed
after sign-in. Consoles use the same addresses for their student-facing link.

## What people share

Requests to an office, lost items, listings, votes, joined clubs, photo uploads, club posts, food and club page changes
live on the server (`server/src/shared.js`). `KINDS` there says for each kind who may read it, which organisation
answers and which answers exist; `MARKS` holds votes, seats and scores; `SETTINGS` what a console may change.

`assets/js/shared.js` holds the signed-in person's view of it in `SHARED`. Every change goes through `share()`, which
returns the whole new view, and `drawShared()` (one in `app.js`, one in `org.js`) redraws the lists. Other people hear
of a change over the messenger's connection; a console without chats asks every 30 seconds.

To add a kind: a row in `KINDS`, one in `KIND_VIEW` and `KIND_ANSWERS`, and a form that calls `shareOr()`.
The console's inbox then shows it by itself.

While nobody from an office can sign in, its pages say so (`DESK_NOTES` in `app.js`). The line goes by itself when an
officer joins. `EXAMPLE_NOTES` marks lists in `data/` that are invented; take a line out with the real data.

## What an office keeps on its page

The rows in `data/` are where a list starts. What an office adds, changes or removes is kept on the server
(`server/src/lists.js`, action `saveRows`) and laid over those rows in the browser by `layLists()` in `shared.js`, so the
pages go on reading `DB`. Taking a row out of `data/` therefore never removes an office's own rows. Publishing takes
level 3, the kitchens' stock level 2. The lists are sent only when they have changed (`known`, `listsAt`).

To add a list: its fields in `LISTS`, its form in `LIST_FORMS` and its office in `LIST_OFFICE` (`lists.js`), and the shape
its page draws in `LIST_ROW` (`shared.js`). The tests check that the four agree.

## State and persistence

These stay in the browser, in `localStorage`: the theme, messages in demo mode (`bmuMessages`), how each chat looks to
you (`bmuChatPrefs`), Sudoku puzzles and best times (`bmuSudoku`), closed sidebar lists (`bmuNavClosed`), a page list closed on a computer (`bmuPageList`), whose
notifications this device gets (`bmuNotify`) and which birthday pop-up was already shown (`bmuBirthdaySeen`).
`bmuClubs` is only read once more, to send what it still holds to the server.

## Today

`appToday()` in `core.js` returns today's date in Tashkent, wherever the device is. Use it, not `new Date()`, for anything
that depends on the day. Tickets, vacancies and revision sessions carry a date and disappear once it has passed, and a
canteen sheet counts as today's menu only in its own week. For a test, `config.app.today` (`"2027-01-23"`) pins another day.
