# Portal server

Holds what must not be public: accounts, personal data and messages. It checks every sign-in, sends each
person only what they may read, and carries messages between devices. It runs on Cloudflare's free plan: one Worker, and one
Durable Object that holds the database and every open connection.

## Turn it on

1. Make an admin key: at least 20 random characters. Keep it private, and never put it in this repository.
2. Deploy. Either press the button and paste the admin key when it asks (it copies this folder into a new
   repository on your GitHub, so later changes here must be copied over too):

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/bhrmv13/students-/tree/main/server)

   or, from a computer with Node.js:

   ```bash
   cd server
   npm install
   npx wrangler deploy
   npx wrangler secret put ADMIN_KEY
   ```
3. Open `<address>/admin`, enter the admin key and load the private tables: one file per table, such as
   `people.json`, or one file holding `{"people": [...], ...}`. `src/private.js` lists the tables and who may
   read each row. Keep your own copy of these files off GitHub, such as on your computer.
4. Cloudflare shows the server's address, like `https://bmu-messenger.<your-name>.workers.dev`. Put it in
   `data/config.json` as `app.messenger_url`. Name it in the Content-Security-Policy tag of each page too.
   While that is empty the portal stays in demo mode. In the same
   change, delete the private tables from `data/`, because everything there is public.
5. On `<address>/admin`, show the join codes and give each one to that person only.
   They use it once, on the sign-in page, and choose a password.

If a student forgets the password, or someone else got their code, press **Reset** on the same page.
Under **Access** on the same page you give somebody a position, change it or take it away, without loading a file.

Changing `ADMIN_KEY` changes every code that has not been used yet.

If the portal moves to another address, change `ALLOWED_ORIGINS` in `wrangler.jsonc` and deploy again.

## Free plan limits

Per day: 100,000 requests (20 incoming messages count as one), 100,000 rows written, 5 million rows read.
Storage: 5 GB, but this server stops taking files at 900 MB, because one object may hold 1 GB on the free plan.
Each person can keep 50 MB of files. A sent message writes about five rows, so writing is the limit reached first, at very
roughly 15,000 messages a day. Past a limit the messenger stops until 00:00 UTC; the free plan does not bill.
Source: https://developers.cloudflare.com/durable-objects/platform/pricing/

## Profiles and friends

Everyone who can sign in sees a person's photo, cover, role and bio. Each picture is a JPEG of up to 400 KB, and a new
one replaces the old. Friends are students who both agreed; only they see each other's birthday. Blocking ends a friendship.

## What people share

Requests, listings, votes, uploads and what the consoles change: `src/shared.js` says who may read and answer each kind.
Feedback sent without a name is stored without one. A photo waits until the Media Club approves it. Saying where you are
on the map reaches friends only and ends after three hours.

## What protects messages

- Private tables are sent only to a signed-in person, row by row. A student gets their own profile, loans and chats,
  and only the directory card of others. Staff get their own desk and roster.
- Issued passwords in a loaded file are thrown away. Nobody can sign in with one.
- A wrong password, an unknown ID and an ID that has not joined all get the same answer.
- A sign-in is tied to a key inside the browser that made it, so a copied token does not work elsewhere.
  Each person can see where they are signed in and sign out one device or all of them.
- Every read and write checks that the student is a member of that chat.
- Passwords are stored as salted PBKDF2 hashes, sessions as hashes that end after 7 days, and guessing is limited.
- Nothing is end-to-end encrypted: whoever controls the Cloudflare account can read it. Turn on two-step sign-in there.

## Birthdays and phone notifications

People type their own day and month in the portal. It is announced only if they choose that, and never to someone
they have blocked or who has blocked them. Once a day, at 9:00 in Tashkent (`PUSH_HOUR` changes the hour), the server
sends the day's birthdays to every device that asked for notifications, 40 at a time to stay inside the free plan.

A device can also hear about new messages, with or without their words (its own choice, in Settings). A message
that is still unread after 8 seconds rings the phone, unless the person is using the portal at that moment or has muted
the chat. The same chat rings again after 5 minutes at the earliest, with the number of messages waiting. The shared
campus and class chats never ring. On a device whose sign-in has run out, the notification names nobody.

- The server makes its own signing key the first time and keeps it in the database. There is nothing to set up.
- The text is encrypted for each device, so Google, Apple, Mozilla or Microsoft carry it without reading it.
- Only those four are ever called. A device is forgotten when its owner signs out or changes their password
  elsewhere, when the account is reset or removed, and when the push service says it is gone.

## Class timetable

The server reads BMU's public timetable from bmutimetable.edupage.org and keeps a copy. No password is involved.
It asks again when the copy is over 15 minutes old and somebody opens the calendar.

## Working on it

```bash
npm install
npm test        # starts a local copy with an empty database and checks it
npm run dev     # needs a .dev.vars file; copy .dev.vars.example
```

Shared chats and desks come from the loaded tables. When someone joins or leaves a class or a desk, load
`conversation_members` or `org_members` again. Someone removed from `accounts` is signed out at once.
