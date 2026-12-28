# Students' BMU

A student portal prototype for British Management University — messages, clubs and societies,
calendar, marketplace, media, campus map, journal, wellbeing and student services.

**Live:** https://bhrmv13.github.io/students-/

> Demo access — sign in with a **BMU ID and your password**, nothing else. The ID is the
> university's own `aBBCCCC` format: a degree letter, a two-digit generation, a four-digit student
> number. Try `u050001` (Alex Smirnov) / `StudentA` — Alex holds no position, so any password works.
> **Consoles are reached from inside the portal**, via *Switch account* above Log out: the list comes
> from your own membership rows, and opening one asks for an authenticator code (always `123 456`).
> Sign in as `u050012` / `EditorinChiefT` to see someone who holds two.
> Passwords are seeded in the database the way a university issues them — *position + first initial*
> — and you can change yours from Settings; there is no forced change on first sign-in.
> Staff have a separate door at [`staff.html`](staff.html) — deliberately not linked from the student
> page. A basic login with no imposed ID shape, straight into their console: try `s060001` /
> `HeadofCateringG` for the Canteen. Only `podcast` and `volunteers` have no way in, because no one
> is a member of them.
> The portal shows whoever signed in. Alex has a full profile; most accounts do not, and show empty
> states instead.
> BMU, its students and everything in `data/` are fictional. No real personal data is used.

## Running it

It must be served over HTTP — the app fetches its content from `data/*.json`, and browsers block
that from `file://`. Opening the file by double-clicking will show a message saying so.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Layout

```
index.html      student sign-in
staff.html      staff sign-in — a separate door
app.html        the student portal
org.html        organisation console (one page, renders whichever org you signed in as)
assets/css/     app.css — every style, shared by both pages
assets/js/      core.js (shared) · login.js · staff.js · app.js · messenger.js · org.js
server/         sign-in, private data and messages, for Cloudflare's free plan (see server/README.md)
data/           content as JSON tables (see docs/SCHEMA.md)
assets/brand/   crest and lion artwork
storage/        buckets for user uploads (empty; mirrors Supabase Storage)
docs/           SCHEMA.md · ARCHITECTURE.md
```

Sign-in is a separate page and the portal is guarded behind it — `app.html` bounces you back if you
are not signed in. Content lives in `data/`, so adding a club or a listing means editing JSON, not
markup.

Note the guard is a page boundary, not a security boundary; see ARCHITECTURE.md.

## Docs

- [`docs/SCHEMA.md`](docs/SCHEMA.md) — every table, as Postgres DDL, plus the storage buckets and
  the notes that matter for moving to Supabase (auth, RLS, timestamps).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — the two-page split and its guard, how a page
  renders, and where the Supabase seam is.

## Status

A static site with a small server in [`server/`](server/README.md) for sign-in, personal data and messages. The
server is off until `messenger_url` is set in `data/config.json`; until then this is a demo with invented people. Most other changes are in-memory and reset on reload. `data/` and `docs/SCHEMA.md` are shaped so a Supabase backend can be dropped in by
changing one function — see ARCHITECTURE.md.

## Versioning

Git tags, `vA.B.C.D`, with [`CHANGELOG.md`](CHANGELOG.md) covering `C` and above:

| Tier | Meaning |
|------|---------|
| `A`  | major — real map features, backend/database, a new platform |
| `B`  | minor full-project — large redesign or a broad bug-fix sweep |
| `C`  | significant — a new feature or page, a scoped redesign |
| `D`  | every other change, however small |

Bumping a tier resets the ones to its right.
