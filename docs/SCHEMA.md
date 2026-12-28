# Students' BMU — data schema

The app reads its content from JSON "tables" in [`/data`](../data). Each file is a flat array of
records that maps 1:1 onto a Postgres table, so migrating to Supabase is a load-and-point exercise
rather than a rewrite.

**Conventions**

- One file per table, named after the table. Each file is a JSON array of row objects.
- `snake_case` column names, string `id` primary keys, `*_id` foreign keys. `accounts.id`
  is the primary key everything points at, via `account_id`; `accounts.bmu_id` sits
  alongside it as the university's own student identifier, which only students have.
- Absent values are `null` — never `""` and never invented.
- Colours/gradients are stored as complete CSS values (`linear-gradient(135deg,#0B2444,#16366A)`),
  so presentation stays data-driven without a theme lookup table.
- Message/post authorship is **denormalized** (`sender_name`, `sender_initials`, `sender_gradient`)
  because senders include non-students — lecturers, club accounts, `Admin`. This mirrors how real
  chat systems snapshot author identity at send time so history doesn't mutate when a profile changes.

---

## Live tables

All 52 tables are loaded by `loadData()` at startup. Every filterable, repeating collection in
the UI renders from one of them; a few one-off page blocks are still markup and have no table here
(see ARCHITECTURE.md).

```sql
create table people (
  id              text primary key,          -- BMU id, format aBBCCCC (the university's own):
                                             --   a    = degree      ('u' = undergraduate)
                                             --   BB   = generation  (two digits)
                                             --   CCCC = student number within that generation
                                             -- Generation counts down with seniority (Year 2 = 05,
                                             -- Year 3 = 04); foundation-year students are 07.
                                             -- e.g. 'u050012', 'u070123'
  name            text not null,
  email           text not null unique,
  initials        text not null,
  avatar_gradient text,
  chat_key        text unique,               -- null if no 1:1 conversation exists
  birthday        text,                      -- 'MM-DD'; year withheld
  role            text,
  group_code      text                       -- teaching group, e.g. 'BBA-2501'; null if none
);

-- What a student has written about themselves. Optional: an account with no row here still
-- has a profile page, which shows an empty state for each part. Never fill the gap with
-- someone else's values.
create table profiles (
  account_id   text primary key references accounts(id) on delete cascade,
  headline     text,
  bio          text,
  badge        text,                         -- the label on the cover
  pills        jsonb,                        -- [{text,cls}]; positions are added from org_members
  stats        jsonb,                        -- {posts,connections,groups,clubs}; counted when absent
  programme    text,
  faculty      text,
  year_label   text,
  study_years  text,
  phone        text,
  joined_label text,
  birth_year   integer,                      -- people.birthday holds MM-DD only
  position     text,
  status       text,
  friend_ids   jsonb,                        -- [accounts.id]; mutual, so one side is enough
  club_ids     jsonb                         -- [clubs.id] joined without holding a position
);

create table profile_posts (
  id             text primary key,
  account_id     text not null references accounts(id) on delete cascade,
  meta_label     text,
  text           text not null,
  reaction_emoji text,
  reaction_color text,
  reactions      integer not null default 0,
  comments       integer not null default 0
);

create table notifications (
  id         text primary key,
  account_id text references accounts(id),   -- null = everyone
  icon       text,
  text       text not null,
  time_label text,
  unread     boolean not null default true,
  link_page  text
);

create table library_loans (
  id         text primary key,
  account_id text not null references accounts(id) on delete cascade,
  title      text not null,
  due_month  text,
  due_day    integer,
  left_label text
);

create table clubs (
  id               text primary key,         -- slug, e.g. 'finance'
  name             text not null,
  emoji            text,
  gradient         text,
  category         text not null,            -- Academic | Sports | Arts & Media | Tech | Cultural | Charity
  members          integer,                  -- null when nobody has given a number
  description      text,
  schedule         text,
  location         text,
  moderates_label  text,                     -- set when the club runs a Journal section
  moderates_tab    text,                     -- quiz | archive | newspaper
  target_page      text                      -- set when the club has a bespoke page instead of the generic one
);

create table club_posts (
  id              text primary key,
  club_id         text not null references clubs(id) on delete cascade,
  author_name     text not null,
  author_initials text,
  author_gradient text,
  time_label      text,
  text            text not null
);

create table club_team (
  id        text primary key,
  club_id   text not null references clubs(id) on delete cascade,
  name      text not null,
  role      text not null,
  initials  text,
  gradient  text
);

-- The clubs coordinator's activity log. This copy is public: no names, notes or private links.
create table club_tracker (
  id        text primary key,
  club_id   text references clubs(id),
  tab       text not null,                   -- the club's tab in the spreadsheet; the import matches on it
  name      text not null,
  roster    integer,                         -- signed up, not how many came
  telegram  text                             -- public channel only
);

create table club_sessions (
  id          text primary key,              -- tracker id + row number in the sheet
  tracker_id  text not null references club_tracker(id) on delete cascade,
  held_on     date,                          -- null when the leader left it out
  room        text, starts_at time, ends_at time,
  hours       numeric,
  held        boolean not null,              -- false = reported as cancelled
  attendance  integer,
  type        text
);

create table conversations (
  id          text primary key,              -- chat key, e.g. 'g2301'
  kind        text not null,                 -- 'chat' (support desks are real chats too)
  category    text not null,                 -- academic | personal | official | community
  audience    text not null,                 -- members  = needs a conversation_members row
                                             -- everyone = campus-wide
                                             -- support  = open to all, but a private thread each
  desk_org    text references orgs(id),      -- 'support' only: whose staff answer
  title       text not null,
  icon        text,
  gradient    text,
  meta        text,
  preview     text,
  preview_account_id text references accounts(id), -- student who wrote it: 'You: ' or 'Aizat: '
  time_label  text,
  date_label  text
);

create table conversation_members (
  id              text primary key,
  conversation_id text not null references conversations(id) on delete cascade,
  account_id      text not null references accounts(id) on delete cascade,
  unread          integer not null default 0
);

create table messages (
  id              text primary key,
  conversation_id text not null references conversations(id) on delete cascade,
  thread_account_id text references accounts(id), -- 'support' only: whose private thread this is
  account_id      text references accounts(id),   -- the sender; null for offices and lecturers.
                                                  -- "mine" = account_id is the signed-in account
  sender_name     text,
  sender_initials text,
  sender_gradient text,
  text            text not null,
  time_label      text
);

create table therapists (
  id              text primary key,
  name            text not null,
  initials        text,
  avatar_gradient text,
  credentials     text,
  rating          text,
  stats           jsonb,                     -- [{n,l}]
  education       jsonb,                     -- [text]
  certifications  jsonb,                     -- [text]
  specialties     jsonb,                     -- [text]
  bio             text
);

create table therapist_slots (
  id           text primary key,
  therapist_id text not null references therapists(id) on delete cascade,
  day          integer not null,             -- day of month (June 2026 in the prototype)
  time         text not null,
  conflict     text                          -- set when it clashes with the student's timetable
);

create table library_items (
  id          text primary key,
  emoji       text,
  color       text,
  title       text not null,
  author      text,
  format      text,                          -- Textbook | Book | Journal | Published Research
  tags        jsonb,                         -- [text] — drives the tag filter
  status      text,
  action      text,                          -- borrow | borrowed | read
  journal_tab text                           -- set when action='read'
);

create table marketplace_items (
  id               text primary key,
  title            text not null,
  price_label      text,                     -- display string, e.g. "120,000 so'm"
  price_value      integer,                  -- so'm, for sorting/filtering
  condition        text,
  category         text not null,            -- textbooks | electronics | clothing | housing | services | other
  emoji            text,
  bg_color         text,
  seller_name      text,
  seller_initials  text,
  seller_id        text references accounts(id)
);

create table media_items (
  id                 text primary key,
  media_type         text not null,          -- photo | video
  duration           text,                   -- videos only
  gradient_from      text,
  gradient_to        text,
  uploader_name      text,
  uploader_initials  text,
  uploader_color     text,
  is_mine            boolean not null default false
);

create table media_albums (
  id         text primary key,
  name       text not null,
  item_count integer not null default 0,
  gradient   text
);
```

`config.json` is a single settings document rather than a table — app metadata, the demo
credential, and the avatar/banner palettes.

---

## Live tables (continued)

The remaining collections, also loaded by `loadData()` and rendered from data.

```sql
create table calendar_events (
  id           text primary key,
  month_abbr   text,
  day          integer not null,
  year         integer not null,
  title        text not null,
  time_label   text,
  detail       text,                         -- modal body; null when the row navigates instead
  category     text not null,                -- academic | social | deadline
  accent_color text,
  link_page    text,                         -- set instead of detail to navigate
  link_tab     text,
  group_code   text                          -- a class for one group; null = campus-wide
);

create table journal_posts (
  id                text primary key,
  category          text not null,           -- academic | cultural | sport | trip | student
  author_name       text not null,
  author_initials   text,
  author_gradient   text,
  author_link_page  text,                    -- author opens a page…
  author_link_chat  text,                    -- …or a conversation
  badge_text        text,                    -- Official | Event | Student
  badge_class       text,                    -- pt-off | pt-evt | pt-stu
  when_label        text,
  body_html         text not null,           -- trusted seed copy, may contain <strong>
  visual            jsonb,                   -- {gradient,[[stop,color]], deco_text, chip, headline, subline, link_page} or null
  reactions         integer not null default 0,
  comments          integer not null default 0,
  liked             boolean not null default false,
  reaction_bubbles  jsonb                    -- [{emoji,color}]
);

create table lost_found (
  id           text primary key,
  status       text not null,                -- Lost | Found
  title        text not null,
  icon_emoji   text,
  location     text,
  date_label   text,
  description  text,
  posted_by    text,
  action_label text                           -- 'Claim' for found, 'I found this' for lost
);

create table jobs (
  id             text primary key,
  title          text not null,
  company        text,
  logo_letter    text,
  logo_gradient  text,
  tags           jsonb,                       -- [{text,cls}]
  job_type       text not null,               -- internship | fulltime | remote
  description    text,
  deadline_label text
);

create table su_team (
  id       text primary key,
  name     text not null,
  role     text not null,
  initials text,
  gradient text,
  chat_key text references conversations(id)   -- null when the member has no 1:1 chat
);

create table su_elections (
  id              text primary key,
  year_label      text not null,
  winner_name     text not null,
  winner_initials text,
  winner_gradient text,
  ticket_name     text,
  also_stood      text
);

create table su_tickets (
  id           text primary key,
  title        text not null,
  emoji        text,
  when_label   text,
  description  text,
  remaining    integer not null default 0,
  price_label  text,
  price_value  integer not null default 0,
  action_label text                            -- 'Buy', or 'RSVP' when free
);
```

---


---

## Study & Revise tables

The Study & Revise page. Materials/quizzes/exams/podcasts/sessions carry a `course` matching the
canonical BBA-2501 module names; child tables (flashcards, quiz_questions) use fixed parent ids.

```sql
create table study_materials (
  id          text primary key,
  course      text not null,
  kind        text not null,                -- lecture | revision | exam_prep   (drives the filter)
  title       text not null,
  description text,
  format      text,                         -- PDF | Slides | Notes | Video | Past paper
  emoji       text,
  color       text,                         -- course accent hex
  meta        text,                         -- e.g. "42 slides · updated Jun 6"
  uploaded_by text
);

create table flashcard_decks (
  id          text primary key,             -- fc-strat | fc-corpfin | fc-marketing | fc-analytics
  course      text not null,
  title       text not null,
  description text,
  color       text,
  emoji       text
);

create table flashcards (
  id       text primary key,
  deck_id  text not null references flashcard_decks(id) on delete cascade,
  front    text not null,                   -- term / prompt
  back     text not null                    -- definition / answer
);

create table academic_quizzes (
  id          text primary key,             -- qz-strat | qz-corpfin | qz-marketing
  course      text not null,
  title       text not null,
  description text,
  difficulty  text,                         -- Easy | Medium | Hard
  color       text,
  emoji       text
);

create table quiz_questions (
  id            text primary key,
  quiz_id       text not null references academic_quizzes(id) on delete cascade,
  question      text not null,
  options       jsonb not null,             -- [text] (3–4)
  correct_index integer not null            -- 0-based index into options
);

create table practice_exams (
  id             text primary key,
  course         text not null,
  title          text not null,
  kind           text not null,             -- test | demo_exam
  duration_label text,
  question_count integer,
  description    text,
  color          text,
  emoji          text
);

create table study_podcasts (
  id             text primary key,
  course         text not null,
  title          text not null,
  description    text,
  episode_label  text,
  duration_label text,
  host           text,
  audio_url      text,                       -- null in the prototype (manual upload)
  color          text,
  emoji          text
);

create table revision_sessions (
  id          text primary key,
  course      text not null,
  title       text not null,
  kind        text not null,                -- revision | club_session          (drives the filter)
  club_id     text references clubs(id),    -- set for club_session, else null
  host_name   text,
  day         integer not null,             -- June 2026
  date_label  text,                         -- e.g. "Mon, Jun 16"
  time_label  text,
  location    text,
  capacity    integer not null default 0,
  registered  integer not null default 0,
  description text,
  color       text
);

create table revision_requests (
  id           text primary key,
  scope        text not null,               -- course | module | semester | component
  target       text not null,               -- what to revise
  topic        text,                         -- focus
  votes        integer not null default 0,   -- student backing → schedule by demand
  requested_by text,
  status       text not null                 -- open | scheduled
);

create table lecturers (
  id           text primary key,
  name         text not null,
  title        text,                          -- e.g. "Module Lead, Strategic Management"
  course       text,
  email        text,
  office        text,
  office_hours  text,
  initials      text,
  gradient      text,
  chat_key      text references conversations(id)
);

-- Jeopardy revision game
create table jeopardy_clues (
  id             text primary key,
  category       text not null,              -- one of 5 board columns
  category_color text,
  points         integer not null,           -- 100 | 200 | 300 | 400 | 500
  clue           text not null,              -- shown to the player
  answer         text not null               -- the response
);

create table jeopardy_rooms (
  id          text primary key,
  name        text not null,
  host        text,
  theme       text,
  visibility  text not null,                 -- public | private
  players     integer not null default 0,
  max_players integer not null default 8,
  status      text,                          -- waiting | in_progress
  code        text,                          -- 6-char join code for private rooms, else null
  color       text
);
```

## Sports Centre

```sql
create table sport_facilities (
  id          text primary key,
  name        text not null,
  emoji       text,
  venue       text,                           -- building + floor / campus
  category    text not null,                  -- court | pitch | pool | studio
  capacity    text,
  price_label text,                           -- "Free for students" or a per-hour price
  open_from   text not null,                  -- "07:00"
  open_to     text not null,                  -- "22:00"
  color       text,
  busy        text[]                          -- sample taken times for the demo's "today"
);
```

Bookings are session-only in the prototype (an in-memory map keyed by facility, day
and hour) and are not persisted. With Supabase they become a `facility_bookings` table
(`facility_id`, `student_id`, `starts_at timestamptz`, `ends_at`), and slot availability
is a query against it rather than the seeded `busy` array.

## Radio

```sql
create table radio_tracks (
  id     text primary key,
  title  text not null,
  artist text not null,
  kind   text,                                   -- original | edit | remix | cover | live | classical
  file   text not null                           -- filename under storage/music/ (played by the in-app radio)
);
```

`file` names an object in the `music` storage bucket; the player builds the audio URL as
`storage/music/` + the URL-encoded filename. Title/artist were verified against streaming
services. The bucket holds the actual audio, which a licensed feed would replace in production.

```sql
create table track_requests (
  id           text primary key,
  title        text not null,
  artist       text not null,
  note         text,                            -- dedication / message to the studio
  votes        integer not null default 0,
  requested_by text,
  status       text                             -- queued | played
);

create table radio_chat (
  id          text primary key,
  author      text not null,
  text        text not null,
  time_label  text,
  account_id  text references accounts(id)   -- null for the studio
);
```

Both are seeded demo state: requests are re-ranked client-side by `votes`, and the studio
chat replies with a canned acknowledgement. With Supabase these become realtime tables
(a request queue the studio can mark played, and a live chat channel).

```sql
create table quiz_leaderboard (
  id         text primary key,
  account_id text not null references accounts(id) on delete cascade,
  points     integer not null default 0
);
```

The campus quiz standings. Finishing any quiz adds `10 × correct answers` to the signed-in
student's row and re-sorts — session-only in the prototype, a real `upsert` under Supabase.

```sql
create table journal_articles (
  id        text primary key,
  category  text not null,                   -- issues | news | lifestyle | studies
  title     text not null,
  excerpt   text,
  emoji     text,
  color     text,                            -- tint/gradient behind the card icon
  meta      text,                            -- date · read time, or the desk that filed it
  label     text,                            -- pill text: "Issue 13", "Campus News", "Lifestyle", "Study"
  authors   text,                            -- studies only
  stats     text,                            -- studies only: "86 ratings · 14 comments"
  link_page text                             -- set instead of a reader modal, to navigate
);
```

Every row renders as the same card, so the Journal feed keeps one shape and one column rhythm.
`link_page` mirrors the modal-vs-navigate convention already used by `calendar_events`.

```sql
create table movie_nominees (
  id           text primary key,
  title        text not null,
  year         integer,
  director     text,
  genre        text,
  synopsis     text,
  emoji        text,
  color        text,                          -- poster tile gradient
  votes        integer not null default 0,
  suggested_by text
);
```

The Movie Club ballot for the next screening. **One vote per student**: the client holds a single
chosen id, so voting for another film decrements the previous one — unlike `revision_requests` /
`track_requests`, which are upvote-any-number lists. Under Supabase this becomes a `movie_votes`
table with a unique `(student_id, poll_id)` constraint and `votes` derived by count.

## Food on campus

Two catering organisations, and the distinction between them is who they feed and on what terms.

```sql
create table canteen_weeks (
  id           text primary key,              -- 'menu-f'
  label        text not null,
  starts_on    date not null,                 -- the Monday the sheet covers
  published_by text not null,
  published_at timestamptz not null,
  status       text not null,                 -- 'live' | 'archived'
  cost         text not null,                 -- 'included'
  staples      jsonb not null                 -- bread + compote/tea, served with everything
);

create table canteen_menu (                   -- one row per SERVED SITTING
  id           text primary key,
  week_id      text not null references canteen_weeks(id) on delete cascade,
  day          text not null,                 -- mon … sun
  service      text not null,                 -- 'lunch' | 'dinner'
  audience     text not null,                 -- always 'dorm' — see below
  serves_from  text not null, serves_to text not null,
  hit          boolean not null default false,-- the pink "Hit" flash on the printed sheet
  mains        jsonb not null,                -- [{en, ru}] — en is the label, ru is as published
  sides        jsonb not null,
  salads       jsonb not null
);

create table canteen_services (               -- who eats when, and on what terms
  id text primary key, org_id text not null references orgs(id),
  name text not null,
  audience text not null,                     -- 'all' | 'dorm'
  days text not null, "from" text not null, "to" text not null,
  on_sheet boolean not null,                  -- is this the published set menu?
  cost text not null,                         -- 'paid' | 'included'
  cost_note text not null, blurb text not null
);

create table cafeteria_items (
  id text primary key, org_id text not null references orgs(id),
  name text not null, category text not null, emoji text,
  price_label text not null, price_value integer not null,
  available boolean not null default true
);

create table catering_stock (                 -- shared shape, both catering orgs
  id text primary key, org_id text not null references orgs(id),
  item text not null, unit text not null,
  qty integer not null, par integer not null  -- par = the level a line should not drop below
);
```

**Two doors, unlinked.** Students sign in at `index.html`, staff at `staff.html`, and neither page
links to the other. Each resolves only its own population — `studentAccountFor()` matches `bmu_id`,
`staffAccountFor()` matches a staff `id` — so neither can be used to discover whether an account
exists on the other side. The staff login imposes no shape on the identifier: `aBBCCCC` is a student
rule, and only blank is refused.

**Staff sign in with a basic login.** `bmu_id` is a *student* identifier, so staff and the admin do
not have one; staff carry an internal `id` (which `org_members` points at) and a password, and go
straight to their console. The admin record remains parked with no credential at all, pending the
design for how such accounts are registered.

Two consoles still have nobody who can reach them — `podcast` and `volunteers` — because they have no
members at all, not because of any credential rule.

**Authority is expressed as tags.** A console's `tag` is the lowercase short name of the club or
profile it belongs to. Holding the tag opens the console; there is nothing to type. For ordinary
people the tags simply *are* their `org_members` rows, so there is one source of truth rather than a
second list to keep in step — `tagsFor()` derives them, and `consolesFor()` turns them into the
switcher's contents.

`admin` is the only tag that is not an org, and it **gives you every tag**: `effectiveTagsFor()`
expands it to all of them rather than special-casing each check, so inspecting someone's tags shows the
truth directly. It belongs to exactly one account, which cannot sign in.

The tag is the horizontal axis — *which* console. `org_members.level` remains the vertical one —
*how much* you may do inside it (1 member · 2 officer · 3 lead).

**The ID shape is enforced at every lookup, not just in the sign-in box.** `isValidBmuId()` in
`core.js` is the single definition of what an identifier is, and `accountFor()`, `hatsFor()` and
`getSession()` all refuse anything that is not exactly `aBBCCCC`. That is deliberate load-bearing
structure rather than tidiness: the admin row is parked with `bmu_id: ""`, and because a blank is
not a valid ID it cannot resolve, cannot be verified against, and cannot pass its authority to
anything. Had blank matched, blanking the row would have *created* the hole instead of closing it —
every empty box would have signed you in as the administrator.

**One account is deliberately inert.** `a000001` (`kind: 'admin'`, `authority: 'absolute'`,
scopes covering every org console, every staff console and a student view) records the authority the
owner will hold — but it has a blank `id`, a blank `password` and `login_enabled: false`, so it cannot
authenticate by any path. `attemptLogin()` refuses it *before* reaching the password check, so there
is no route in rather than a difficult one. It carries no `org_members` rows either, which keeps it
off every console's People roster, and nothing about its reach is written down: there is no `tags` or
`scopes` list on the account. The rule lives in code — an account of `kind: 'admin'` holds `admin`,
and `admin` expands to every tag — so a new organisation is reachable with no edit anywhere.

**Working convention.** A session that genuinely needs to act as the administrator may set any ID
satisfying `aBBCCCC` and any password on that row, and **must blank both again before the session
ends**. Working admin credentials are never committed. The row is a placeholder with a shape, waiting
on the design for how non-student logins get registered at all — the same open question as the staff
ID scheme, which is still a placeholder by intent.

**The set menu is for dorm residents, and only they see it.** `accounts.residence` (`'dorm'` |
`'off_campus'`) is what decides it. BMU has exactly one dormitory and it is on campus, so there is no
hall column to carry — the boolean fact is the whole fact. A student who does not live there is not
shown the sheet at all, which is true to life: it is published to residents, so nobody else knows what
is on. That is a visibility rule, not a restriction on eating: the Canteen counter is open to
everyone, and the Food page says so on the same screen.

**Every row in `canteen_menu` is `audience: 'dorm'`.** The sheet is the residents' entitlement:
**one free set each** — a main, a side, a salad, bread and a drink — covered by the dorm fee.
`residentCount()` × `SETS_PER_RESIDENT` is therefore the kitchen's headcount, which is where the
console's "sets to prepare" figure comes from. Residents can order off the counter as well, or
instead; that part is paid on the spot like anyone else's.

**Why the sheet is dinner-only Monday to Friday.** The Canteen counter serves *both* lunch and dinner
on weekdays, à la carte, to anyone on campus — so residents eat lunch there like everyone else and no
set lunch is published. At the weekend there are no classes, the counter's weekday service does not
run, and the sheet adds lunch as well as dinner. The published sheets show this pattern plainly; the
causal explanation is inferred rather than confirmed by the Canteen, and the UI wording stops short of
stating it as policy.

Six real weeks are seeded (54 sittings) — one `live`, the rest archived, which is what gives the
console a publish action with visible consequences.

## Access model — two axes

```sql
create table orgs (
  id           text primary key,              -- 'helpdesk', 'newspaper', 'student'
  name         text not null,
  tag          text not null unique,          -- AUTHORITY TAG: lowercase short name
                                             -- ('helpdesk', 'su', 'cafeteria'); holding
                                             -- it is what opens this console
  kind         text not null,                 -- student | service | union | club
  emoji        text, gradient text,
  portal       text not null,                 -- 'app' (student portal) | 'org' (console)
  student_page text,                          -- the page this org mirrors on the student side
  inbox        text                           -- table name whose rows arrive in this console
);

create table accounts (
  id         text primary key,                -- internal key every account has; what the
                                              -- referencing tables point at
  bmu_id     text unique,                     -- the university's own STUDENT id, aBBCCCC.
                                              -- NULL for anyone who is not a student: staff
                                              -- are not students and neither is the admin.
                                              -- For a student, id = bmu_id.
  name       text not null,
  initials   text,
  password   text not null,                   -- held by the university, as a university holds it
  kind       text not null,                   -- 'student' | 'staff' | 'admin'
  residence  text,                            -- 'dorm' | 'off_campus'; null for staff
  login_enabled boolean not null default true,-- false = exists, cannot authenticate
  authority  text,                            -- 'absolute' on the admin record
  scopes     jsonb                            -- what that authority would cover
);

create table org_members (                    -- a HAT, not a login
  id         text primary key,
  org_id     text not null references orgs(id) on delete cascade,
  account_id text not null references accounts(id),  -- the account, which may be staff
  name       text not null,                   -- denormalized: staff and club members are
  initials   text,                            -- not all in `people`, same reason as messages
  position   text not null,                   -- 'Editor-in-Chief', 'Desk Officer'…
  level      integer not null                 -- 1 member · 2 officer · 3 lead
);
```

**Two fields, and nothing else: your BMU ID and your password.** `accounts` resolves the ID to
exactly one person, and the password only proves it. There are no organisation codes any more —
An organisation has no login of its own at all — no code, no password, no row in `accounts`. A club
or an office is not something you sign in *as*; it is something a signed-in person opens. What you may
open is not something you type;
it is what the database already says about you.

- **A student** lands in their own portal, and switches to any console their `org_members` rows give
  them from inside it. The authenticator is asked at the moment of switching.
- **Staff** have no student account, so the console *is* the destination: password, then authenticator.
  Holding several, they pick one first.

The switcher is the only route to a console, which is what makes a person with three positions
workable — previously they had to sign out and back in to change hat.

The same person can hold different levels in different orgs (Roman Tsoi is Treasurer of the SU but
President of the Math Club) with one identity, one password and no second account.

**Passwords.** `accounts.password` is the password the university holds for you — seeded in the
database ahead of time, the way a university issues one, rather than sent out as an invite. It is a
real password, not a placeholder: there is no forced change on first sign-in. You may still change it
whenever you like from either portal, and changes live in `localStorage` under `bmuCreds`, keyed by
`bmu_id`. Duplicates across people are harmless, because no password is ever resolved *to* anyone.

*Known gap:* because a static site cannot write back to `data/`, a change is per-browser and the
table keeps the seeded value. With a backend, `password` disappears entirely — Supabase Auth stores a
hash, `accounts` becomes a profile row linked to `auth.users(id)`, and `usesDatabasePassword()` reads
a `password_set_at` column instead of inferring from local storage.

**A student who holds no position is not asked for a password at all** — any value is accepted, an
org code included, since without a hat the code matches nothing and is just a string they typed.
Deliberate: those accounts reach no console, publish nothing and manage nobody, so there is nothing
for a password to guard, and the prototype stays open to walk through. This holds only while they are
still on the issued password; choosing one in the changer is a deliberate act, and it is enforced from
then on. The check applies in full to everyone who does hold a position.

Every `u…` ID has a student account; every `s…` (staff) ID has only consoles, so staff sign in with
their org code — which keeps the authenticator in front of every console without exception.

Because the acting member is known, work is attributable — `lost_found.handled_by` records
"Bekzod Karimov · Desk Officer", so console work shows on the student side.

**Still an access model, not a security model.** Passwords are compared in plaintext in the browser
and stored unhashed in `localStorage`, and the second step is a fixed demo code — a static site has
no server to verify a real TOTP against, and any secret committed to a public repo would not be
secret. Real deployment needs Supabase Auth (hashed credentials, a real authenticator enrolment) plus
RLS keyed on `org_members`.

## Storage buckets

[`/storage`](../storage) mirrors the Supabase Storage buckets. Empty in the prototype (uploads are
held in memory and vanish on reload); each maps to a bucket of the same name.

| Bucket        | Holds                                    | Referenced by                     |
|---------------|------------------------------------------|-----------------------------------|
| `avatars`     | profile pictures                         | `people.avatar_url` *(to add)*    |
| `banners`     | profile cover images                     | `people.banner_url` *(to add)*    |
| `media`       | uploaded photos and video                | `media_items.file_url` *(to add)* |
| `club-logos`  | club artwork beyond the emoji fallback   | `clubs.logo_url` *(to add)*       |
| `uploads`     | attachments and anything uncategorised   | —                                 |

Brand artwork (`assets/brand/`) is version-controlled rather than uploaded, since it ships with the
app rather than being user content.

---

## Notes for the Supabase migration

1. **Auth replaces `config.auth_demo`.** The single demo credential becomes Supabase Auth; `people`
   gains a `user_id uuid references auth.users`. "Self" is already the session's account rather
   than a flag in the data, so `buildMe()` only has to read `auth.uid()` instead.
2. **Row Level Security.** `conversation_members` lets RLS express "a student reads only their own
   threads", and `messages.thread_account_id` does the same for support desks. Today that filter
   runs in the browser (`conversationForMe()`), so it is display only: every row still ships to
   every visitor until RLS exists.
3. **`time_label` / `date_label` are display strings, not timestamps.** They exist because the
   prototype pins "today" to 2026-06-12. Real tables should carry `timestamptz` and format at render.
4. **Counters are denormalized** (`clubs.members`, `journal_posts.reactions`). In Postgres these
   become views or triggers over the real membership/reaction tables.
