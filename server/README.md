# Messenger server

Carries messages between students' devices. It runs on Cloudflare's free plan: one Worker, and one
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
3. Cloudflare shows the server's address, like `https://bmu-messenger.<your-name>.workers.dev`. Put it in
   `data/config.json` as `app.messenger_url`. While that is empty the portal stays in demo mode.
4. Open `<address>/admin`, enter the admin key and a BMU ID or staff ID, and give the join code to that person only.
   They use it once and choose a messenger password.

If a student forgets the password, or someone else got their code, press **Reset** on the same page.
Changing `ADMIN_KEY` changes every code that has not been used yet.

If the portal moves to another address, change `ALLOWED_ORIGINS` in `wrangler.jsonc` and deploy again.

## Free plan limits

Per day: 100,000 requests (20 incoming messages count as one), 100,000 rows written, 5 million rows read.
Storage: 5 GB, but this server stops taking files at 900 MB, because one object may hold 1 GB on the free plan.
Each person can keep 50 MB of files. A sent message writes about five rows, so writing is the limit reached first, at very
roughly 15,000 messages a day. Past a limit the messenger stops until 00:00 UTC; the free plan does not bill.
Source: https://developers.cloudflare.com/durable-objects/platform/pricing/

## What protects messages

- Every read and write checks that the student is a member of that chat.
- Passwords are stored as salted PBKDF2 hashes, sessions as hashes that end after 7 days, and guessing is limited.
- Messages are **not** end-to-end encrypted: whoever controls the Cloudflare account can read them.

## Working on it

```bash
npm install
npm test        # starts a local copy with an empty database and checks it
npm run dev     # needs a .dev.vars file; copy .dev.vars.example
```

`src/rooms.js` lists the shared chats and the staff who answer for each desk. When someone joins or leaves a desk,
change it there and deploy again. It must match `data/`; the tests check that.
