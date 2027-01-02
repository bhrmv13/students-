# Changelog

Version tiers (`vA.B.C.D`), most- to least-significant:

- **A** — major: e.g. a real map feature release, a database/backend connection, a new platform port.
- **B** — minor full-project: e.g. a huge redesign, a huge bug-fix sweep.
- **C** — significant: e.g. a new feature/page, a scoped redesign.
- **D** — every single update, no matter how small.

Bumping a tier resets every tier to its right to `0`. Each entry below corresponds to a git tag of the same name.

**Entry policy:** `D`-tier bumps don't get a changelog entry — the git commit message is the record for those. Only `C`/`B`/`A` bumps are logged here, with detail scaling up by tier: `C` entries stay brief (matching the style below), `B` entries go fuller, and `A` entries are the most thorough — a real milestone deserves a real write-up.

## v2.0.0.0 — 2027-01-02

**The portal is an app.** A new page, `get.html`, gives each device its own way to install it, and is linked from
the sign-in page and from Settings. The links disappear once you are in the app.

**Android** has an installer, `downloads/students-bmu.apk`. It opens the live site, so site updates arrive without
installing again, and notifications work as they do in the browser. An address bar shows until the domain confirms
the app; `apps/README.md` has the steps.

**iPhone and iPad** use Safari's Add to Home Screen, which is free and also has notifications. Apple allows
installers only from paid developer accounts. The iPhone app in `apps/ios` can be put on an iPhone from a Mac with Xcode;
it opens the app lock with Face ID, plays the radio with the screen locked, and hides messages in the app switcher.

**Windows and Mac** have their own apps, `downloads/students-bmu-setup.exe` and `downloads/students-bmu.dmg`. Both open the
live site in a window of their own. Neither is signed with a paid certificate, so the computer asks once before it opens them.

**App lock.** In Settings, a person can choose a PIN for their device, off by default. They stay signed in, and the app asks
for the PIN when it opens and after 2 minutes away. Where the device allows it, fingerprint, face or screen lock opens it too. The
stored sign-in is encrypted, so skipping the lock page gives nothing. Five wrong tries erase it, and the password is asked for.

## v1.4.1.0 — 2027-01-02

**Phone notifications for messages.** A message that stays unread for a few seconds rings your phone, even when the site
is closed. Tapping it opens that chat, and reading the chat anywhere clears it. Settings has a choice for each device:
nothing, only who wrote, or the words too. It stays quiet while you are using the site, for muted chats, and for the
shared campus and class chats. Mute now follows you to all your devices. Devices that already had birthday notifications
keep only those until you tick *New messages*.

## v1.4.0.0 — 2027-01-02

**A new look for every page.** Text is larger and the same size on every screen, and buttons are easier to hit. The
colours are built on the blue of the BMU crest, as in Messages, in both themes. The sections of a page are underlined
and filters are small pills, so the two no longer look alike. A club is a small coloured tile beside its text.

- **Clubs** show their own pictures, taken from their Telegram channels. The ones without a picture keep the emoji tile.
- **Phones** have a bar at the bottom with Journal, Calendar, Messages, Notifications and Menu. It shows unread numbers.
- **On a computer** the page list is open from the start. Close it, and it stays closed in that browser.
- **Lists** of people, books and communities stand side by side where there is room, and forms keep a comfortable width.
- **The map** has solid buildings with readable names. On a phone it can be moved sideways.
- **A page with nothing on it yet** says so in a box of its own. Green and amber labels are darker, so they can be read.

## v1.3.3.0 — 2027-01-02

**Leader and Moderator.** Everyone with a position is one of the two, in every console alike. Moderators read and answer
what students send; leaders also publish and appoint moderators. The Member level is gone. Instead the clubs coordinator
can open every club's console to look, with *Open* beside the club on the People tab, and sees who is in it but not what
students sent there.

## v1.3.2.0 — 2027-01-02

**The consoles run the student pages.** A new tab, Student page, lets the lead of an office keep what students see
there: tickets with a limit, revision sessions, courts, classes, vacancies, books, articles, films, communities, quizzes,
opening hours and calendar events. The Canteen can make and publish a new week's menu, and both kitchens can add
dishes, prices and stock lines. A club's lead edits their club's own page, and all 38 clubs have a console. The clubs
office can add a club, and approving a proposal opens that form filled in.

An answer can carry a note for the student, and it can be changed or taken back. If two officers answer at once, the
second is told. When a student cancels something that was confirmed, the office sees it. Long inboxes can be searched, and
bookings are in order of their time.

## v1.3.1.0 — 2027-01-02

**Access levels that match the real portal.** Three levels mean the same in every console, and the server decides them
in one place. A member sees the console and who is in it. What students send, the coordinator's spreadsheet and student
chats are for officers and leads. Leads add, change and remove people on the People tab, the clubs office appoints club
leads, and the owner does both for everyone on the admin page, where the last changes are listed. A change works at once,
also on a page that is already open. Somebody who loses a position leaves its student chats straight away, not at their
next sign-in. A club's page names its leads by itself. The unused administrator account type is gone, a people file with
a wrong level or organisation is refused, and a chat can no longer be opened with an ID nobody has.

## v1.2.3.0 — 2027-01-02

**Bug fixes in Messages.** Text you are writing is kept when you go back to the list, open the same chat again or edit
another message. Older messages load only when you scroll up to them, and a dropped connection no longer moves you
away from what you were reading. Unread counts clear correctly, a deleted message also disappears from replies that
quoted it, and a phone that was asleep reconnects within seconds. Back closes an open photo before it closes the chat.
Pasting from Word or Excel gives the text, not a picture of it. *Load older messages*, *Try again* and quotes work in
the HelpDesk and Career windows too.

A phone on its side shows one chat at a time, as it does upright, and wide screens keep both sides of a conversation
near each other. Club chats show the club's own picture where it has one.

## v1.2.2.0 — 2027-01-02

**A round of bug fixes and layout fixes.** You can cancel something that was already confirmed for you, such as a court
or a plan, and remove requests, tracks, films and lost items that were answered. The oldest answered one also makes room
when you reach the limit. Quick taps on the kitchens' stock all count, court bookings always start from today, and
notices say when they came. Everyone in a private quiz room hears when it is closed. On the pages: photo rows fill the
width again, initials of people without a colour are visible in team lists, map pins are no longer cut off, requests
are no longer a box inside a box, and food weeks are named by their date. The library no longer claims to be connected
to BMU's database.

## v1.2.1.0 — 2026-12-28

**BMU's class timetable in the calendar.** The Classes tab shows your own group's week from the timetable BMU publishes
on EduPage, and any other group's week can be chosen. The server reads it again when its copy is more than 15 minutes
old, so changes at BMU appear here too. Your classes for the next seven days are also among the events in the
Overview. The invented BBA-2501 week is gone.

## v1.2.0.0 — 2026-12-28

**Features that only looked as if they worked now do.** What you send or choose is saved on the server, reaches the
people it should, and is there after a reload and on your other devices.

- **Requests reach an office.** Lost and found reports, court bookings, book requests, ticket reservations, feedback,
  club proposals and song or revision requests arrive in the inbox of the organisation that answers them. The answer
  comes back as a notification with the name of the person who gave it. Two people cannot book one court for one time.
- **Things students share with each other.** Marketplace listings, votes, the studio chat, the film ballot and Jeopardy
  rooms are the same for everyone and change live. Photo uploads wait for the Media Club's approval.
- **Consoles.** Every organisation has a working inbox. Clubs can post on their page and see who joined. Menus, sold out
  dishes, stock and the coordinator's changes to club pages are no longer kept in one browser.
- **Your own things.** Calendar events, the CV, joined clubs, saved vacancies, read notifications and quiz points stay.
- **Map.** Say which building you are in, and only your friends see it, for three hours. The old switch claimed to share
  your location and did not.
- **Removed, because nothing was behind them:** donating to invented fundraisers, playing podcasts with no recording,
  starting exams with no questions, and applying for example vacancies. Those pages now say what is missing. A page also
  says so while nobody from its office can sign in yet.

## v1.1.9.0 — 2026-12-28

**Messages in BMU's own style.** The chats use the blue of the BMU crest, with its lion faint in the background and
groups in the shape of its shield. The time and "Read" stand once under a run of messages instead of in every bubble,
and the bars above and below a chat are see-through. On a phone, a held message rises out of the chat, with the
reactions above it and the actions below. An event that changes nothing on the screen no longer redraws the chat.

## v1.1.8.0 — 2026-12-28

**Profiles others can see, and friends.** Your photo, cover, role and bio are saved on the server, and everyone who can
sign in sees them: in Messages, on the quiz leaderboard, and on your profile, which opens from your photo. *Add
friends* on the Friends tab finds people by name or BMU ID. They get a request and accept or decline it. Friends see
each other's birthday, and blocking someone ends the friendship. Names come from the university list, so *Edit profile*
no longer pretends to change them.

## v1.1.7.0 — 2026-12-28

**New look for Messages.** Chats are in one list, newest first, with larger pictures and text, and the search also finds
students you have not written to yet. Bubbles carry their own time and ticks, and each person's name keeps its colour.
On a phone an open chat fills the screen and the phone's Back returns to the list; the message box stays above the
keyboard. Hold a message for its actions, or pull it to the left to answer it. Warnings now appear over the chat.
HelpDesk, Career and the desks' consoles have the same look.

## v1.1.5.0 — 2026-12-28

**Signed-in devices.** Settings, and the account menu in the consoles, now list where you are signed in and when each device was last used.
You can sign out one device, or every device at once. A sign-in is also tied to a key that never leaves the browser, so
a copied sign-in does not work on another device, and the pages may send data only to the portal's own server.

## v1.1.4.0 — 2026-12-28

**What testers asked for.** Log out, Settings and a light/dark switch stay at the bottom of the sidebar; on phones the
end of the list was cut off below the screen. The radio can be paused or stopped from any page. In Messages on a phone,
a swipe goes to the next filter. Your row on the quiz leaderboard is highlighted and says "You".

## v1.1.3.0 — 2026-12-28

**The real date and real contacts.** The site uses today's date in Tashkent instead of a fixed 12 June 2026. Tickets,
vacancies, revision sessions and menus whose date has passed no longer show as current. The calendar has the
Students' Union's announced events, and club meetings show the announced times.

Office pages show the rooms, phones, hours and channels that BMU publishes. Invented ratings, member counts and figures
are gone. Counselling is booked on PickTime, the page the office uses, instead of a pretend calendar.

## v1.1.2.0 — 2026-12-28

**One menu for switching consoles.** *Switch console*, a button at the top of the portal and of every console, shows where you are and
lists your student account and all your consoles, so any of them opens from any other. It replaces *Switch account* at
the bottom of the sidebar and the back arrow in the consoles. The password is asked for again only after 30 minutes
without switching, and going back to the student account returns to the page you left.

## v1.1.1.0 — 2026-12-28

**Real photos on the Media page.** Photos are kept on the server and only signed-in people can open them; none are in
this repository. Albums are made from the photos, replacing three invented ones, and choosing an album shows its photos.
The grid keeps each photo's own shape and fits its rows to the screen.

## v1.1.0.0 — 2026-12-28

**A check of every page, link and button, and the fixes.** Every page was opened at four screen sizes, and in dark
mode on a computer. The buttons were pressed as a student, a club leader and each staff desk.

**Links.** Every page and club has its own address, so Back, reload, bookmarks and shared links work; a link opened
before sign-in is followed after it. "Student-facing view" in the consoles opens the right page. It is hidden for staff,
who have no student portal and were left on an empty page. Journal cards open the article they name, and the
Students' Union's Telegram is a real link.

**Calendar.** Dots match real events, added events land in the month they belong to, and choosing a day or a month
shows only what is there.

**Clubs.** Clubs no longer show "Joined" for everyone. Joining shows the same on the card, the club page and the
Calendar.

**Honest previews.** Pages with no office or payment behind them say that nothing is sent or charged. A new student no
longer sees somebody else's library loan or class clash. A Jeopardy room code that does not exist is refused.

**Layout.** Calendars fit on the screen, map labels are not cut on phones, the profile photo button no longer covers
the initials, and pages open at the top.

**Keyboard and screen readers.** Every control can be reached and pressed from the keyboard, dialogs are announced,
labels belong to their fields, and an empty required field is marked.

## v1.0.4.0 — 2026-12-28

**Birthdays and phone notifications.** On a birthday the portal opens a pop-up with a button to write to that person.
Everyone adds their own day and month in Edit profile, and it is announced only if they tick the box; the year is
never asked for. In Settings a person can turn on notifications for a device, and the server then sends birthdays
there at 9:00 in Tashkent, even when the portal is closed. The portal can be added to a phone's Home Screen, which
iPhones need before they allow notifications.

## v1.0.3.0 — 2026-12-28

**Games, and sidebar lists that close.** Quiz and Sudoku move from Community to a new Games list. Every list in the
sidebar opens and closes from its heading, and the browser remembers which ones were closed. A closed list
shows a dot when something inside it is unread.

## v1.0.2.0 — 2026-12-28

**Sudoku.** A new page under Community, with four levels and a new puzzle every time. Each puzzle has exactly one
solution. There are undo, hints and a best time for each level, and repeated numbers turn red.
Unfinished puzzles are kept in the browser, one for each level.

## v1.0.1.0 — 2026-12-28

**No invented people on the public pages.** Made-up lecturers, therapists, trainers, librarians, desk staff, authors,
election winners and map friends are gone. Pages name the office instead, or say that nothing has been added yet.
The Students' Union team now comes from the server, so only signed-in people see it. Therapist booking says it is a
preview that nobody receives. The studio chat no longer answers by itself. Map buildings are readable in dark mode.

## v1.0.0.0 — 2026-12-28

**A real sign-in and a private database.** Until now every file about people was public and passwords were
compared inside the visitor's browser. The portal can now keep that data on its own server, on Cloudflare's free
plan, and the server decides what each person receives. It stays off until `messenger_url` is set.

**What moves to the server.** Nineteen tables that name people: accounts, contact details, profiles, positions,
chats, notifications, library loans, and what students post. A student receives their own records and only a
directory card for others: no phone, dormitory status or, unless they are friends, birthday. Staff receive their
own desk and roster. The Canteen is told how many residents to cook for, not who they are.

**One password everywhere.** Each person joins once with a code from the owner and chooses a password, used for the
portal, the consoles and the messenger. Issued passwords such as `StudentA` stop working. Opening a console asks
for the password again in place of the fixed `123 456`. Changing a password signs out every other device.

**The clubs coordinator's spreadsheet**, with leaders' names and notes, is kept on the server for that office
and removed from the browser.

**For the owner.** The admin page loads the private tables and lists join codes. Shared chats and desks now follow
the loaded tables, so a change of class or staff no longer needs a new deployment.

## v0.2.11.0 — 2026-12-28

**A clubs coordinator, with a console.** The new BMU Clubs Office looks across every club: who is
meeting and who has gone quiet, what the student Clubs page says about each club, and what students
propose. "Propose a club" now reaches somebody, and the student sees the answer.

**The coordinator's spreadsheet.** The console imports the activity tracker as an .xlsx, read in the
browser and never uploaded. The site ships a copy of its session log without names or notes.

**The Clubs page has 21 more real clubs.** Seven come from the spreadsheet and fourteen from the Students'
Union list. What nobody has published, such as a time or a member count, stays blank.

## v0.2.10.0 — 2026-12-28

**Photos and files in messages**, up to 5 MB each. Photos are made smaller before they are sent, which
also removes the place and device a camera writes into them. Only people in the chat can open a file, and
deleting the message deletes it.

**The HelpDesk and the Career Centre can answer.** Their consoles have a Messages tab with one private
chat per student, shared by the staff of that desk. Staff join the messenger with a code, as students do.

**Blocking.** Either side of a private chat can close it, and open it again.

## v0.2.9.0 — 2026-12-28

**The messenger works.** Messages are kept, and can be answered, edited, deleted, reacted to and
searched. Students can start groups, add and remove people, and leave. Ticks, "online" and the typing
dots now mean what they say; before, they were drawn whatever happened.

**A server for it, not switched on yet.** `server/` is a small Cloudflare Worker for the free plan that
carries messages between devices, with its own join codes and passwords. Until its address is put in
`config.app.messenger_url`, the portal says it is in demo mode and keeps messages in the browser.

**Honest edges.** Club channels are read-only, and the HelpDesk and Career chats say that nobody can
answer there yet. The attachment button is gone until attachments exist.

## v0.2.8.0 — 2026-12-28

**The portal shows whoever signed in.** Alex Smirnov was written into `app.html`, so every student saw
Alex. The sidebar, profile, messages, quiz points, notifications, marketplace listings, CV builder,
timetable, map and library loans now read the signed-in account.

**Alex's details moved into the data.** New tables: `profiles`, `profile_posts`,
`conversation_members`, `notifications` and `library_loans`. The `is_self` flags are gone; a message is
yours when its `account_id` is you, so the same thread reads correctly from both sides. HelpDesk and
Career Advisor threads are private to each student.

**Empty states instead of someone else's life.** An account with no profile row says so, field by
field. Positions still appear, because they come from `org_members`.

## v0.2.7.0 — 2026-08-31

**Staff sign-in became a basic, working login.** `aBBCCCC` is a *student* rule, so nothing is imposed
on the shape of a staff identifier any more — only that it is not blank, since blank is the parked
admin row's id and nothing may inherit its authority. Staff carry a password again and go **straight
into their console**: identifier, password, done. No authenticator step, and no student portal on the
way, because staff do not have one. Only someone holding more than one position is asked which console
they want.

**The two doors no longer reference each other.** The cross-links are gone in both directions: you
reach `staff.html` because you were told where it is. They still resolve separate populations —
`studentAccountFor()` on `bmu_id`, `staffAccountFor()` on a staff `id` — so neither can be used to
discover whether an account exists on the other side.

**Twenty-three of twenty-five consoles are reachable again.** The seven staff-run ones that had no way
in — HelpDesk, Wellbeing, Sports, Career, LRC, Canteen, Cafeteria — are back, which also restores the
Canteen console that operates the student Food page. Only `podcast` and `volunteers` remain, and that
is because they have no members at all rather than any credential rule.

*The authenticator still stands in front of every console a **student** opens, via Switch account or
Moderate. Staff bypass it by design under this change; say the word if it should apply to them too.*

## v0.2.5.0 — 2026-08-30

**`person_id` became `id` and `bmu_id`.** The old name broke the project's own rule — *string `id`
primary keys, `*_id` foreign keys* — by giving a foreign-key spelling to a table where the person *is*
the row. `accounts` now has an internal `id` that everything points at, plus `bmu_id`: the
university's own student identifier, which only students have. Staff are not students and neither is
the administrator, so their `bmu_id` is null. Referencing tables use `account_id`, because the account
they point at may be staff.

**A password is now just a password.** `initial_password` became `password`: the one the university
holds for you, seeded in the database the way a university seeds one rather than sent out as an invite
to thousands of students. It is a real password, not a placeholder to trade in, so the forced change
on first sign-in is gone. Changing it stays available from Settings.

**Organisations have no login at all.** `orgs.login_code` is deleted rather than deprecated. A club or
an office is not something you sign in *as*; it is something a signed-in person opens. Consoles are
reached only from inside the portal — by *Switch account*, or by the new **Moderate** control, which
appears on a page when you hold the tag of the organisation running it and opens that console. Both
ask for the authenticator code. Moderate replaces two buttons that had been wired to
`showPage('clubs')` and went somewhere unrelated for everybody.

**Staff get their own door.** `staff.html`, at its own link, cross-linked with the student card. The
student field enforces `aBBCCCC` strictly, so a staff identifier could not be typed into it even once
they have a credential — the two populations need two doors. Each resolves only its own: the student
page matches on `bmu_id`, which only students have, and the staff page matches staff by their internal
id, so neither can be used to discover whether an account exists on the other side. A staff id typed
into the student box now returns "no BMU ID matches that" rather than confirming the account.

**Only students can sign in for now.** Staff have no `bmu_id`, a blank password and
`login_enabled: false`; they keep an internal `id` so the People rosters still resolve, and are to be
administered through the admin profile once that is designed. Said plainly, because it is visible:
**nine consoles currently have nobody who can reach them** — helpdesk, wellbeing, sports, career, lrc,
canteen and cafeteria are staff-run, and podcast and volunteers have no members. The sixteen club
consoles held by students work as before. This is an interim state pending the login scheme for
non-students, not a regression.

## v0.2.4.0 — 2026-08-30

**Organisation codes are gone.** The sign-in form is now a BMU ID and a password, and nothing else.
Codes like `BMU-NEWS` were always a routing device rather than a credential, and asking someone to
type one to reach a console they already hold a position in was backwards: what you may open is not
something you should have to know, it is what the database already says about you. `orgs.login_code`
survives as a label; nothing reads it as a way in.

**Consoles moved inside the portal.** *Switch account*, above Log out in the sidebar, lists the
positions your ID carries — drawn from your own `org_members` rows and labelled with the authority
each one gives you (member, officer, lead). Opening one asks for the authenticator code, so the
second factor still stands in front of every console. This is also the first time a person holding
several positions can move between them at all: Timur is Editor-in-Chief of the Newspaper and a PR
Executive in the SU, and until now reaching the second meant signing out. Staff have no student
account, so for them the console remains the destination — password, then the code, choosing first if
they hold more than one.

**The ID field enforces `aBBCCCC`.** The university's own format: one Latin letter for the degree, two
digits of generation, four of student number. Enforced as you type rather than only on submit, so a
wrong character never lands in the box, with the caret preserved when editing mid-string. The seeded
IDs already fitted the format, so no data moved — only the documented reading of it changed.

**Authority became tags.** Every console carries one — the lowercase short name of the club or
profile it belongs to (`helpdesk`, `su`, `cafeteria`, `media`) — and holding the tag is what opens it.
For ordinary people the tags simply are their membership rows, so nothing new has to be maintained.
`admin` is the one tag that is not an org and gives you every tag; it belongs to exactly one account.
Tags are the horizontal axis, *which* console; level stays the vertical one, *how much* inside it.

**An account can now exist without being able to sign in.** `login_enabled: false` and no password is
refused before the password check, so there is no route in rather than a hard one. The admin record
(`a000001`) is exactly that: it holds the `admin` tag, so it resolves to all 27 tags, every one of the
25 consoles and a student view — absolute authority, recorded in full — while carrying no password and
`login_enabled: false`. The authority is written down; the way in is deliberately absent, waiting on
the design for how non-student logins get registered at all.

*Also: the password exemption for students who hold no position no longer reaches staff or admin
accounts, which hold no student position either but exist precisely to carry authority.*

## v0.2.3.0 — 2026-08-29

**BMU Canteen and BMU Cafeteria, and a Food page that knows where you live.** Two new structural
faces, so both get a console like every other organisation. The Canteen's console is the first one in
the project that operates something students actually see: publishing a different week, or marking a
sitting sold out, changes the Food page immediately. Both sides read one store, because the console
and the portal are separate documents and in-memory state cannot cross between them.

**The residents' weekly sheet.** Six real published weeks are seeded — 54 sittings, transcribed from
the Canteen's own sheets, each dish carried in English with the original Russian underneath. The sheet
is dinner Monday to Friday and adds lunch at the weekend, when there are no classes. Every sitting is
a set: a main, a side, a salad, bread and a drink.

**Who sees it, and who pays.** Accounts now carry `residence`. BMU has one dormitory, on campus, so
that single flag is the whole fact. Students living there get **one free set each**, covered by the
dorm fee, and the sheet is published to them a week ahead so they know what their set will be — which
is also where the console's "sets to prepare" headcount comes from. Students who do not live in the
dormitory are not shown the sheet at all: it is published to residents, so in practice nobody else
knows what is on. That is a visibility rule and not a restriction on eating — the
Canteen counter serves lunch and dinner à la carte to everyone on weekdays, the page says so on the
same screen, and residents can order off the counter too, paying the difference on the spot.

**Club categories.** Four clubs — Cybersport, Book Lovers, Board Games and Volunteers — moved from
`Tech`, `Cultural` and `Charity` to `Others`. Those three categories had no filter tab on the Clubs
page, so the clubs carrying them only ever appeared under *All*; `Others` is a real tab, so they are
now reachable by filter. (This change came from outside the release's own work and was carried in
with it — recorded here so the history is complete.)

**Also.** The Cafeteria console runs its counter (20 items, availability toggles) and both consoles
run stock against par levels. The dormitory now appears on the campus map, and a seeded news item
that implied several off-campus dorms was retargeted. Catering consoles no longer report "0 in the
inbox" they do not have, and consoles without an inbox stopped promising one in their subtitle. Fixed an unhandled promise
rejection from the browser password-manager call, which had been logging an error on every sign-in.

## v0.2.2.0 — 2026-07-27

**Your BMU ID is now the login, everywhere.** One field, one identity, whichever portal you are
heading for — a new `accounts` table turns the ID into exactly one person. This replaces v0.2.1.0's
arrangement, where an org login was resolved *by password*: that made the password identify as well as
authenticate, so two members choosing the same one became ambiguous, and the only way to stop it —
"that password is taken" — would have leaked someone else's secret. Memberships are now hats rather
than logins, and duplicate passwords are harmless because no password is ever resolved to a person.

**The password field does one of two things.** Your password opens your own student account. An
**organisation code** typed there instead — `BMU-NEWS`, `BMU-HD` — opens that org's console, but only
if the database already places your ID in that org. The console therefore knows who is acting and in
what position before it asks for anything, so its sign-in screen asks only for the authenticator code.
The code is not a secret and never stands in for one: it routes, and the second step admits.

**Two deliberate asymmetries.** A student who holds no position is not asked for a password at all —
any value is accepted, an org code included, since without a hat the code matches nothing and is just
a string they typed. Those accounts open no console, publish nothing and manage nobody, so a password
would guard nothing, and the prototype stays open to walk through; everyone holding a position is
checked in full, as is any plain student who deliberately sets a password of their own in the changer.
Conversely staff have no student account, so a password alone lands them nowhere by
design — the org code is their only way in, which puts the authenticator in front of every console
without exception. Alex Smirnov keeps `StudentA`.

*Unchanged from v0.2.1.0: the code is always `123 456`, passwords are compared in plaintext and stored
unhashed in `localStorage`. Still an access model, not a security model.*

## v0.2.1.0 — 2026-07-26

**Real credentials, replacing the identity-as-password stopgap.** Signing in no longer accepts a
person's ID as their password — that was never a secret. Every membership is now issued a real
starting password: the position with punctuation stripped plus the first letter of the first name, so
the Newspaper Club's editor starts on `EditorinChiefT` and the HelpDesk's desk officer on
`DeskOfficerB`. You are made to replace it the first time you sign in, and can change it whenever you
like afterwards from either portal.

**The first field now decides the route.** A **student ID** identifies the student — the ID is who
you are, the password only proves it. An **organisation** selects that org's console, and there the
*password* is what identifies which member is acting. One consequence worth knowing: an issued org
password has to be unique inside its org, while student passwords needn't be, because the ID has
already said who you are.

**Two-step verification on org accounts.** They carry the elevated powers, so they clear an
authenticator code before the session exists; students skip it entirely. Sign-in became a three-step
machine in one card — credentials, code, choose-your-own-password — and no session is created until
every step passes.

*The second step is deliberately visual: the code is always `123 456`. A static site has no server to
verify a real TOTP against, and any shared secret committed to a public repo would not be secret, so
real Google Authenticator support would add ceremony rather than security. The flow is built so that
swapping in a server check means replacing one function. Passwords are likewise compared in plaintext
and stored unhashed in `localStorage` — still an access model, not a security model.*

## v0.2.0.0 — 2026-07-26

**The portal gains a mirror side.** Every structural face of the university — the HelpDesk, the
Students' Union, Wellbeing, the Sports Centre, the Career Centre, the LRC and all 17 clubs — now has
an organisation console behind the same front door. `index.html` stops being the student portal's
sign-in and becomes the single door to every portal.

**Access is two axes.** The login field is the **organisation** (its designated code, e.g. `BMU-NEWS`,
or simply its name) and decides *which portal renders at all* — horizontal. The password is your
**personal ID** and decides *who you are inside that org* — vertical — resolving through
`org_members` to a position and one of three levels: member, officer, lead. The same person can sit
at different heights in different orgs: Roman Tsoi is Treasurer of the Students' Union but President
of the Math Club, and the console reflects that without him having a second account.

Because the vertical credential is an identity rather than a shared secret, work is attributable:
resolving a Lost & Found report in the HelpDesk console stamps it *"Handled by Bekzod Karimov · Desk
Officer"*, and that shows on the student side. That is the mirror — the two platforms are the same
data seen from opposite ends.

`org.html` is one page for all 24 organisations rather than 24 files: identity, an inbox of what
students actually sent, and the people who can act on it, all gated by level. The HelpDesk console is
wired end-to-end as the proof, reading the real `lost_found` table students post into; the remaining
orgs share the same shell and gain their own inboxes as those are wired.

Guards run both ways — a student session opening the console is returned to the student portal, and
an org session opening the student portal is returned to its console.

*Caveat, stated plainly: using an identity as the password means the credential is not a secret. This
is an access **model**, not a security model — real deployment needs Supabase Auth plus row-level
policies keyed on `org_members`.*

## v0.1.3.0 — 2026-07-25

**The Movie Club can now pick what it watches next.** Until now the club existed as data only — three
rows and no interface — so its card opened the shared About/Feed/Members view, which cannot express the
one thing a film club actually does.

It gets a page of its own (routed the same way the Volunteers Club is, via `target_page`) built around
a **ballot for the next screening**: five nominated films, each with poster tile, director, genre and
synopsis, a live share bar and percentage, and a *Leading* tag that follows the front-runner.

The vote is a real ballot, not an upvote list — **one vote per student**. Voting for another film moves
your vote rather than adding a second one, and tapping your own choice withdraws it. That is a
deliberate departure from the revision-request and radio-request widgets, which are upvote-any-number
by design.

Students can also **suggest a film**, which joins the ballot carrying the suggester's vote. Voting
closes at the screening itself, and the page states when and where by reading the club's own schedule
rather than hard-coding it. An *About this club* link keeps the club's feed and coordinator reachable,
which routing to a bespoke page would otherwise have hidden.

## v0.1.2.0 — 2026-07-25

**The Journal feed is one shape now.** Fusing the Journal into a single page left four components in
three containers behind: past issues were a cover grid, campus news a full-width list of rows,
lifestyle a second cover grid with different proportions, and studies wide bordered blocks. Scrolling
the feed changed card shape *and* column rhythm three times.

All eighteen articles now render as the same card — `.st-card`, the component already used fourteen
times across Study & Revise — in one grid, with a category pill instead of a section heading. Cards
share a width and their footers line up across a row, so the page holds its rhythm no matter which
filter is active.

It is also **data-driven** now: a `journal_articles` table feeds one renderer, so a new article is a
JSON row and cannot drift out of shape. That fixed two things found on the way: six of the seven
lifestyle cards had **no click handler at all** — they looked interactive and did nothing — and the
studies could not be opened either. Every card now opens a reader; the studies keep their star rating
and feedback box, moved into that reader so the card itself stays identical to its neighbours.

## v0.1.1.0 — 2026-07-25

A fix sweep across ten reported issues, three of which were regressions from the readability pass.

**The crests and the favicon.** Making the crest injected rather than hardcoded exposed two flaws in
the artwork pipeline. `crest-white.svg` carries `clipPath` ids that `crest-navy.svg` doesn't, so
injecting the white shield into two places at once duplicated those ids across SVG roots and the
artwork silently vanished — which is why only *dark* theme lost the header and Students' Union crests.
Separately the favicon was built from the inline copy, whose `width`/`height` are stripped so CSS can
size it; a favicon data URI has no CSS and needs those dimensions to rasterise at all. The crest loader
now returns both forms — one safe to inline, one intact for the tab icon.

**Radio told you it was playing when it wasn't.** `play()` flips `paused` to false synchronously, so
the player showed "Now playing" with an animating equaliser through the entire multi-megabyte download.
Buffering is now a real third state: the status reads *Buffering*, the row and play button show it, and
it clears only on the `playing` event — with a 200 ms gate so cached tracks don't strobe, and clears on
error/abort so it can never stick.

**The quiz leaderboard was a painting.** It was static markup no code could reach. It now renders from
a `quiz_leaderboard` table joined to `people`, and finishing any quiz awards 10 points per correct
answer and re-sorts.

**Bookings that claimed to reach the Calendar now do.** Booking a therapist said "Added to your
Calendar" and never added anything; revision-session registration had the same gap. Both now go through
one shared `addToCalendar()` helper, so every booking path stays in step with the June grid.

**Share-location did nothing.** It toggled a CSS class that no stylesheet defined. It now actually
hides and restores the "you are here" marker.

**Messages** (no longer "Groups & Messages") got the attention it needed: the unread count was a
hardcoded `7` against a real total of 22 and never cleared — it now comes from the data and drops when
you open a conversation. The 🌐 Community section had no filter tab and was unreachable. And the thread
itself now reads like a real messenger: consecutive messages from one sender group into a block instead
of restamping the avatar and name, own messages carry ✓✓, 1:1 rows show presence, the composer has
attach and emoji, and a typing indicator precedes replies. Seed conversations gained natural bursts,
since none previously had two messages in a row from the same person.

Also: a ✕ beside "Mark all read" closes the notifications panel — it opens on the left, but its only
control lived in the right-hand nav. And tab bars now scroll sideways instead of wrapping onto a second
row.

## v0.1.0.0 — 2026-07-25

An app-wide readability pass, driven by measured contrast rather than taste. Every ratio below is
WCAG, where body text needs **4.5:1**.

**Text that failed, in both themes.** Muted text — timestamps, meta lines, captions, the sidebar's
section labels — never passed. `--t3` was **2.61** in light and **3.65** in dark; the nav labels were
**2.24** in both. All now clear AA (**4.82–6.76**). The semantic chips fared worse in dark: the SU tag
sat at **2.74** and error red at **3.15**, because the hues stayed at their light-mode values while
their tint backgrounds went translucent. Brightened, they now measure **5.5–8.0**.

**Navy was doing two jobs.** `--navy` was both the chrome colour *and* the ink for profile initials,
focus rings and selected states. On a dark surface that ink landed at **1.10:1** — invisible. It is
split: `--navy*` is chrome only, and a new `--navy-ink` lightens in dark (**9.15**). That restores the
profile initials, every keyboard focus ring, the selected chat row, booked calendar days — and the ✓
in the theme picker that selects dark mode, which had been invisible in the mode it was selecting.

**The chrome now adapts, and the crest follows it.** The header and sidebar were hardcoded navy in
both themes, so in dark they sat at **1.10:1** against the page and the boundary disappeared. Light
mode now gets light chrome with the **navy** crest; dark keeps dark chrome with the **white** crest —
so the logo genuinely flips per theme. The header crest was previously a hardcoded inline copy that
could never respond to anything; it is now injected from the same artwork as the others, by one rule:
*the crest follows the luminance of the surface behind it.*

**Crest fallbacks were wrong.** Before the artwork fetched, the sign-in card showed a *white shield on
a white card* — invisible — and the Students' Union crest was an incomplete 5-path copy of the 9-path
original. Both now use the real navy crest, which also removes a latent clipPath id collision.

**Four favicon bugs.** It was gated behind the app-theme crest despite needing the browser-scheme one;
shipped `href=""`, which resolves to the page URL and made the browser fetch the HTML as an icon; could
stay stale forever if the OS scheme flipped before the artwork loaded; and mutated `.href`, which
browsers often ignore for a cached icon — it now replaces the `<link>` element.

Finally, the remaining hardcoded light patches adapt: the campus map panel and ~14 pastel thumbnails
now map onto the existing tint tokens instead of staying bright white in dark mode.

## v0.0.13.0 — 2026-07-25

**The Journal is now a single feed.** Newspaper and Articles were still two tabs holding one thing —
the magazine and the writing around it — so they are fused. The featured issue sits at the top as a
permanent hero, and everything below it (past issues, campus news, lifestyle, studies) lives under one
category filter: **All · Issues · Campus News · Lifestyle · Studies**. No tab-within-a-tab, and 18 items
in one place instead of split across two levels of navigation.

**The weekly quiz now runs the quiz it advertises.** The Quiz page promoted a 12-question *General
Knowledge Battle*, but its Start button launched an 8-question Strategic Management quiz from Study &
Revise — the card described something that did not exist. The general-knowledge quiz has been written
(12 questions, mixed history/science/geography, a couple of them local), and the page's headline,
question count, duration and prize now render **from the quiz data**, so the advertised numbers can no
longer drift from what it actually asks. Course quizzes stay on Study & Revise; the club's quiz stays here.

## v0.0.12.0 — 2026-07-25

The Journal is decomposed: what deserved its own page got one, and what was scattered got merged.

**Radio is now a page**, run by a new **BMU Podcast Club**, and gains the two features it was missing:
**track requests** — submit a song, artist and dedication, with a vote-ranked "most requested" queue
marked *Queued* / *Played* — and a **direct studio chat**, a live-styled thread to whoever is on air.
The player, playlist and schedule move across intact.

**Quiz is now a page** too, run by the Intellectual Games Club, keeping the weekly quiz and leaderboard.

Both are reachable from the page list *and* from their club's page, so a club now links to the thing
it actually runs rather than to a Journal tab.

**Campus News, Lifestyle and Studies merged into one *Articles* feed** with category tags and an
All / Campus News / Lifestyle / Studies filter — all 14 articles kept, just no longer split across
three tabs that each held a handful.

**Media Archive left the Journal** (the Media page already covers it) and **Announcements was removed**,
pending a dedicated threads-style page. The Journal is now simply **Newspaper + Articles**.

## v0.0.11.0 — 2026-07-24

The Journal → **Radio** tab now actually plays music.

Ten student-uploaded tracks in `storage/music` are wired into a real audio player — play/pause,
next/previous, a seek-progress bar, and a clickable playlist with a live equalizer on the now-playing
row. Each track's **title and artist were verified against streaming services** before being labelled
(so the file "SOPHIE VYZEE [MELODIC PART EXTENTED EDIT]" is correctly the song *VYZEE* by *SOPHIE*, an
edit; "ぴぽぴぽ (Pipo Pipo)" is by *Serani Poji*; "affection" by *BETWEEN FRIENDS*), and stored in a new
`radio_tracks` table (thirty-four tables now). It plays both `.mp3` and `.m4a`, and handles unicode
filenames (Cyrillic, Japanese) by URL-encoding the audio path. The old placeholder that only toggled a
label is gone. Note: the audio files ship in the repo, so a licensed feed would replace them in production.

## v0.0.10.0 — 2026-07-24

Loaded the **official first issue of BMU Magazine** into Journal → Newspaper.

A featured card now leads the Newspaper tab — the real cover ("Study here — Succeed anywhere") with an
*Official first issue* tag — and opens an in-app reader showing the imported 29-page PDF
(`storage/newspaper/bmu-magazine-issue-01.pdf`), with an *Open in new tab* fallback. The reader is a
deliberately self-contained module (one issue config + an isolated overlay) so it can be replaced by a
native journal publisher/reader later without touching the rest of the Journal. It relies on the browser's
built-in PDF viewer, so display is best on desktop Chrome/Safari; the imported file is heavy (~27 MB),
which a later native reader will supersede.

## v0.0.9.0 — 2026-07-24

Simplified the header and moved its actions into the left navigation.

The header used to carry three controls on the right — a profile-photo menu, a notifications bell and a
chat button. All three are gone. The photo's menu items already had homes (My Profile, HelpDesk,
Students' Union and Log out are nav items; the profile page has its own Edit-profile button), so only
**Settings** and **Edit profile** needed a place — both now sit in the sidebar's Account section.
**Notifications** becomes a nav item too, carrying the unread-count pip and opening the same panel; the
chat button was pure duplication of Groups & Messages and was just removed. The header is now the logo
and the nav toggle alone, giving the crest room to breathe, and the page list is shown by default on
desktop (still an off-canvas drawer on mobile).

Also on the Study & Revise **Revisions** tab: a third session kind, **SU**, alongside Official and Club —
Students'-Union-run study-skills and past-paper sessions, filterable like the rest.

## v0.0.8.0 — 2026-07-24

The **Gym** page becomes the **Sports Centre**, and gains facility booking.

Renamed to cover more than the fitness room, the page now leads with a **Book** tab: nine bookable
facilities (courts, a football pitch, a pool lane, a studio) rendered from a new `sport_facilities`
table and filterable by type. Booking a facility opens a day-and-time picker — a seven-day window of
hourly slots, with already-taken times greyed out — and a confirmed slot appears under *Your bookings*
and on the main Calendar in one step. The old Profile / Schedule / Subscription tabs are folded in as
*Fitness centre* / *Classes* / *Membership*. Sign-in copy from the previous release is unrelated;
this is purely the Sports Centre. `docs/SCHEMA.md` documents the new table and the `facility_bookings`
shape it becomes under Supabase.

## v0.0.7.0 — 2026-07-23

New **Study & Revise** page — a study hub for BBA-2301, built entirely data-driven from 12 new tables.

Seven tabs: **Materials** (lecture / revision / exam-prep, filterable by kind and course), **Flashcards**
(flip-card decks, 40 cards across four courses), **Practice** (interactive academic quizzes plus tests
and demo exams), **Podcasts** (manually-uploaded study casts with a play/pause bar), **Jeopardy**, **Revisions**,
and **Lecturers** (module-lead contacts with office hours).

The **Revisions** tab is the centrepiece: a June schedule that mixes official course sessions with
academic-club study sessions (Math Club, Analytics, Finance, Debate, Intellectual Games), each with
seat counts and one-tap registration — and a *request-a-revision* form with a vote-ranked "most
requested" list, so sessions get scheduled from real student demand rather than assumption.

**Jeopardy** adds quiz-battle revision: a 5×5 board (five course categories × 100–500 points) you
play solo, plus a lobby of public rooms to join and private rooms created with a shareable code.

The quiz runner was generalised out of the old Journal-only stub, so the Journal's "Start quiz" and
the Study quizzes share one implementation. Both sidebars (left nav, notifications) now scroll
internally when their content overflows a short screen. Course content — flashcards, quiz questions,
exam papers, session schedule — was generated course-accurately and verified against the four core
BBA-2301 modules. `docs/SCHEMA.md` documents all 12 tables, checked column-by-column against the JSON.

## v0.0.6.0 — 2026-07-23

Sign-in becomes a real page, and the sign-in experience is rebuilt around what actually goes wrong.

**Two pages instead of an overlay.** The portal used to sit in the same document as the sign-in
screen, merely hidden — anyone could reveal it from devtools. It now lives in its own `app.html`,
and `index.html` carries no portal markup at all (10 KB against 135 KB). `app.html` runs a guard in
`<head>` that bounces to sign-in before any markup parses; signing in navigates to it for real and
logging out clears the session and returns. Shared code moved to `assets/css/app.css` and
`assets/js/core.js`, with `login.js` and `app.js` per page — the sign-in page fetches only the demo
credential and the crest, so nothing about the portal is loaded until you are through the door.
The guard is a page boundary, not a security boundary; Supabase Auth is what will make it enforceable.

**A second prompt when sign-in fails.** Skipping the welcome notice and then failing to sign in used
to leave only a one-line error. A failed attempt now explains the likely cause — that a real BMU ID
or password cannot work, because the portal is not connected to the university's login system yet —
shows the demo account, and offers to fill it in. Accepting fills both fields with the same
highlight flash a browser autofill gives. Declining reveals a demo-account card beneath the sign-in
card, with a copy button per field. A "Trouble signing in?" link keeps the explanation reachable
without nagging on every attempt, and the permanent hint under the form is gone.

**Browser password manager.** The form is now a real `<form>` with `autocomplete="username"` and
`autocomplete="current-password"`, and a successful sign-in calls `navigator.credentials.store()`,
so the browser can offer to remember the login. Storage is the browser's own — the app never
persists a credential itself.

## v0.0.5.0 — 2026-07-23

Restructured the prototype around a real data layer and made every control actually work.

**Data layer.** Content moved out of `index.html` into `data/*.json` — **20 normalized tables**
(people, clubs + posts + team, conversations + messages, therapists + slots, library, marketplace,
media + albums, calendar events, journal posts, Lost & Found, vacancies, SU team/elections/tickets,
config) fetched at startup and joined by `assembleViews()`. That join is the single seam a Supabase
backend swaps into; see `docs/SCHEMA.md` for the Postgres DDL — every documented column matches the
shipped JSON, checked column-by-column — and `docs/ARCHITECTURE.md` for the migration path.
`index.html` now holds only functional code; the two inline crest SVGs moved to `assets/brand/` and
are fetched per theme.

Every filterable, repeating collection renders from a table. Per-item behaviour that might have
justified keeping markup is encoded as data instead: a calendar event carries either a `detail`
string (opens a modal) or a `link_page`/`link_tab` pair (navigates), and a journal post carries an
optional `visual` object plus an author link that is either a page or a chat key. A few one-off page
blocks — the Calendar's club-schedule cards, the Journal's Lifestyle tab, and the Volunteers Club's
communities and fundraising lists — remain as markup; none is filtered or reused.

**Filters — the headline fix.** An audit of all 414 interactive controls found 48 confirmed
problems, most of them filter bars that were pure decoration: they carried no category data and had
no handler, so clicking only moved the highlight pill. Now live on Clubs, Marketplace, Media,
Calendar, Journal announcements, Lost & Found and Vacancies, each with an empty state when a
category legitimately has no matches. Items created at runtime carry the same attributes, so new
listings and uploads are never orphaned behind an active filter.

**Every chat lives on the Messages page.** The HelpDesk and Career Advisor conversations previously
existed only on their own pages, reachable from Messages as navigation shortcuts rather than real
threads. They are now real conversations rendered from `messages`, and the widgets on those pages
render from the same table, so there is one source of truth. Also added: the Volunteers Club chat
(previously excluded because the club has a bespoke page), and 1:1 chats for Kanat Zhumagulov and
Jasur Tashkentov, who were in the directory without one — 35 conversations in total, and the
`shortcut` conversation kind is gone.

**Other fixes.** Journal Post now publishes and Event opens the add-event modal; Like updates the
reaction count instead of just recolouring; Start quiz runs a real quiz rather than sticking on
"Loading…". Club "Add to Calendar" buttons genuinely add and remove events, calendar day cells
filter the agenda, and SU ticket purchases appear in the Calendar as the UI promises. Profile →
Sabina and SU → Roman Tsoi now open their own conversations instead of someone else's, and the map's
"you are here" marker no longer pretends to be clickable.

**Housekeeping.** Repo reorganised into `assets/`, `data/`, `storage/` (buckets mirroring Supabase
Storage) and `docs/`; superseded prototypes deleted; README added.

Note: because content is now fetched, the app must be served over http(s) — opening a downloaded
copy directly from disk shows an explanatory message instead of failing silently.

## v0.0.4.3 — 2026-07-23

Baseline entry marking the switch from filename-based versioning to git tags + this changelog. Repo structure simplified: the prototype now lives at `index.html` in the repo root (previously duplicated into a `docs/` folder to work around GitHub Pages' naming requirement — no longer needed since there's just one file now).

Recent feature history folded into this baseline:
- Login gate with demo credentials, first-run "this is a demo" notice, show/hide password toggle.
- Full theme system: Light / Dark / System / Daylight-cycle modes via Settings, with theme-aware logos (including the browser-tab favicon) and a dark-mode-safe color audit across the app.
- Header avatar replaced with an Options dropdown (profile, edit profile, notifications, settings, support, log out).
- Groups & Messages: per-chat message history (fixing chats not updating on switch), category filters, chat customization (nickname/colour/mute), add-by-BMU-ID/email.
- Mobile responsiveness pass: off-canvas sidebar drawers, single-pane sliding chat view with swipe-back gesture, stacked two-column layouts.
- Hosting moved from local-file sharing to GitHub Pages, after diagnosing that Telegram's in-app file preview (iOS Quick Look) doesn't run JavaScript at all.
