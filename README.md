# Students' BMU

A student portal prototype for British Management University — messages, clubs and societies,
calendar, marketplace, media, campus map, journal, wellbeing and student services.

**Live:** https://bhrmv13.github.io/students-/

> Demo access — ID `BMU2301001` (or `a.smirnov@bmu-edu.uz`), password `BMU@2026`.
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
index.html      the app — markup, styles, behaviour
data/           content as JSON tables (see docs/SCHEMA.md)
assets/brand/   crest and lion artwork
storage/        buckets for user uploads (empty; mirrors Supabase Storage)
docs/           SCHEMA.md · ARCHITECTURE.md
```

Content lives outside `index.html`, so adding a club or a listing means editing JSON, not markup.

## Docs

- [`docs/SCHEMA.md`](docs/SCHEMA.md) — every table, as Postgres DDL, plus the storage buckets and
  the notes that matter for moving to Supabase (auth, RLS, timestamps).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how a page renders, where the backend seam is,
  and which collections are data-driven versus markup-with-filters.

## Status

Front-end only. There is no backend yet: everything except the theme preference is in-memory and
resets on reload. `data/` and `docs/SCHEMA.md` are shaped so a Supabase backend can be dropped in by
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
