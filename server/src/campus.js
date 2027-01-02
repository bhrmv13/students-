import { Shared, SHARED_SQL } from './shared.js';
import { DurableObject } from 'cloudflare:workers';
import { cleanUpload, visibleTo } from './private.js';
import { holds, Roles, ROLES_SQL } from './roles.js';
import { birthdayText, campusDay, campusHour, datesOn, goodDate } from './birthdays.js';
import { deviceName, goodPublicKey, makeNonce, newNonceKey, proven } from './devices.js';
import { goodSubscription, newPushKey, sendPush } from './push.js';
import { classesOf, FRESH_MS, groupNames, readTimetable, TIMETABLE_PAGE } from './timetable.js';

const ID_RE = /^[a-z][0-9]{6}$/;
const EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🎉'];
const MAX_TEXT = 4000;
const PAGE = 50;
const MAX_GROUP = 200;
const MAX_FILE = 5 * 1024 * 1024;
const PART = 1024 * 1024; /* one stored row can hold 2 MB */
const USER_FILES = 50 * 1024 * 1024;
const ALL_STORAGE = 900 * 1024 * 1024; /* the free plan allows 1 GB in one object */
const SESSION_MS = 7 * 24 * 3600 * 1000;
const HASH_ROUNDS = 100000; /* the most Workers' PBKDF2 allows */
const CHUNK = 500000; /* characters of JSON in one stored row, which can hold 2 MB */
const MAX_DOC = 1000000;
const MAX_DEVICES = 10; /* per person, for notifications */
const SEEN_MS = 10 * 60000; /* how often a device's last use is written down */
const PUSH_BATCH = 40; /* one run may call 50 outside addresses on the free plan */
const PUSH_TRIES = 3;
const NOTICE_MS = 8000; /* a message read within this time rings no phone */
const QUIET_MS = 5 * 60000; /* an unread chat rings again after this at the earliest */
const AWAY_MS = 75000; /* the portal pings every 30 seconds while it is connected */
const enc = new TextEncoder();

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const tokenHash = (sent) => sha256(String(sent || '').split('.')[0]);

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: HASH_ROUNDS }, key, 256));
}

const MAX_PICTURE = 400 * 1024;
const MAX_ASKED = 100;
const SIGNED_OUT = { status: 401, data: { error: 'Please sign in again.' } };

/* A cover chosen from the portal's colours. The page only shows one it knows. */
const COLOUR = /^linear-gradient\([\w#%(),.\s-]{1,200}\)$/;
const cardOut = (c) => ({ id: c.user, headline: c.headline, bio: c.bio, photo: c.photo, cover: c.cover });
/* the bytes of a base64 jpeg of up to 400 KB, or null */
function jpegBytes(text) {
  if (typeof text !== 'string' || text.length > MAX_PICTURE * 4 / 3 + 4) return null;
  try {
    const b = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? b : null;
  } catch { return null; }
}

/* A refusal the person should read, as opposed to a bug. */
class Refusal extends Error {}

export class Campus extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.tables = new Map(); /* private tables, parsed; the database has the real copy */
    this.rate = new Map(); /* sends per user; losing it on hibernation is harmless */
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users(
        id TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, epoch INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS resets(id TEXT PRIMARY KEY, epoch INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS convs(
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, owner TEXT, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members(
        user TEXT NOT NULL, conv TEXT NOT NULL,
        from_seq INTEGER NOT NULL DEFAULT 0,  -- someone added later does not see what came before
        last_read INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(user, conv)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS members_conv ON members(conv);
      CREATE TABLE IF NOT EXISTS messages(
        seq INTEGER PRIMARY KEY AUTOINCREMENT, conv TEXT NOT NULL, sender TEXT NOT NULL, cid TEXT NOT NULL,
        text TEXT NOT NULL, reply INTEGER, at INTEGER NOT NULL, edited INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS messages_conv ON messages(conv, seq);
      CREATE UNIQUE INDEX IF NOT EXISTS messages_cid ON messages(sender, cid);
      CREATE TABLE IF NOT EXISTS reactions(
        seq INTEGER NOT NULL, user TEXT NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY(seq, user, emoji)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS blocks(user TEXT NOT NULL, other TEXT NOT NULL, PRIMARY KEY(user, other)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS files(
        id TEXT PRIMARY KEY, conv TEXT NOT NULL, owner TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
        size INTEGER NOT NULL, w INTEGER, h INTEGER, at INTEGER NOT NULL, seq INTEGER);
      CREATE INDEX IF NOT EXISTS files_owner ON files(owner);
      CREATE INDEX IF NOT EXISTS files_conv ON files(conv);
      CREATE TABLE IF NOT EXISTS file_parts(file TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(file, n));
      CREATE TABLE IF NOT EXISTS docs(name TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(name, n)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS birthdays(user TEXT PRIMARY KEY, md TEXT NOT NULL, announce INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS devices(
        endpoint TEXT PRIMARY KEY, user TEXT NOT NULL, session TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL, text TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS notices(  -- unread chats that a phone should hear about: due while one is waiting, told once it rang
        user TEXT NOT NULL, conv TEXT NOT NULL, due INTEGER, told INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user, conv)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS cards(
        user TEXT PRIMARY KEY, headline TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '',
        photo TEXT, cover TEXT);  -- photo and cover name a picture; a cover can also be a colour
      CREATE TABLE IF NOT EXISTS pictures(id TEXT PRIMARY KEY, user TEXT NOT NULL, data BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS friends(  -- one row per pair: who asked, and whether the other agreed
        user TEXT NOT NULL, other TEXT NOT NULL, agreed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user, other)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS friends_other ON friends(other);
      CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
    `);
    this.sql.exec(SHARED_SQL);
    this.sql.exec(ROLES_SQL);
    this.roles = new Roles(this, Refusal);
    this.shared = new Shared(this, Refusal);
    /* added after the first release, so an existing database needs it too */
    if (!this.all('PRAGMA table_info(messages)').some((c) => c.name === 'file')) {
      this.sql.exec('ALTER TABLE messages ADD COLUMN file TEXT');
    }
    if (!this.all('PRAGMA table_info(posts)').some((c) => c.name === 'note')) this.sql.exec('ALTER TABLE posts ADD COLUMN note TEXT');
    const later = {
      sessions: { device: 'TEXT', started: 'INTEGER', seen: 'INTEGER', pub: 'TEXT' },
      members: { muted: 'INTEGER' }, /* null until the person chooses */
      devices: { chats: 'INTEGER NOT NULL DEFAULT 0' }, /* new messages: 0 no, 1 who wrote, 2 what they wrote too */
      outbox: { conv: 'TEXT', due: 'INTEGER NOT NULL DEFAULT 0' },
    };
    for (const [table, columns] of Object.entries(later)) {
      const has = this.all(`PRAGMA table_info(${table})`).map((c) => c.name);
      for (const [name, type] of Object.entries(columns)) if (!has.includes(name)) this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
    this.sql.exec('CREATE INDEX IF NOT EXISTS devices_user ON devices(user)');
  }

  one(q, ...args) { return this.sql.exec(q, ...args).toArray()[0] || null; }
  all(q, ...args) { return this.sql.exec(q, ...args).toArray(); }

  /* ── private data ── */

  readDoc(name) {
    const parts = this.all('SELECT data FROM docs WHERE name=? ORDER BY n', name);
    return parts.length ? JSON.parse(parts.map((p) => p.data).join('')) : null;
  }
  writeDoc(name, value) {
    this.sql.exec('DELETE FROM docs WHERE name=?', name);
    if (value === null) return;
    const text = JSON.stringify(value);
    for (let n = 0; n * CHUNK < text.length; n++) this.sql.exec('INSERT INTO docs(name,n,data) VALUES(?,?,?)', name, n, text.slice(n * CHUNK, (n + 1) * CHUNK));
  }
  table(name) {
    if (!this.tables.has(name)) {
      const rows = this.readDoc('table:' + name) || [];
      this.tables.set(name, name === 'org_members' ? this.roles.over(rows) : rows);
    }
    return this.tables.get(name);
  }
  account(id) { return this.table('accounts').find((a) => a.id === id && a.login_enabled !== false) || null; }

  async signedIn(token) {
    const user = await this.session(token || '');
    return user && this.account(user) ? user : null;
  }
  async data(body, ua) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    /* a session from before devices had names */
    this.sql.exec('UPDATE sessions SET device=? WHERE token=? AND device IS NULL', deviceName(ua), await tokenHash(body.token));
    const friendship = this.friendship(user);
    return { status: 200, data: { ...visibleTo(user, (t) => this.table(t), friendship.friends, (id) => this.birthdayOf(id).md),
      friendship, cards: this.all('SELECT * FROM cards').filter((c) => this.account(c.user)).map(cardOut),
      shared: this.shared.all(user),
      birthday: this.birthdayOf(user), birthdays: { day: campusDay(), people: this.celebrating(user) } } };
  }

  /* ── profiles and friends ── */

  /* What a person says about themselves, for everyone who can sign in. A field left out stays as it is. */
  async profile(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    this.throttle(user);
    const old = this.one('SELECT * FROM cards WHERE user=?', user) || { headline: '', bio: '', photo: null, cover: null };
    const line = (v, max) => {
      const s = String(v ?? '').trim();
      if (s.length > max) throw new Refusal('That is too long. The limit is ' + max + ' characters.');
      return s;
    };
    const card = { ...old, user };
    if (body.headline !== undefined) card.headline = line(body.headline, 100);
    if (body.bio !== undefined) card.bio = line(body.bio, 500);
    const added = [];
    for (const slot of ['photo', 'cover']) {
      const v = body[slot];
      if (v === undefined) continue;
      if (!v) card[slot] = null;
      else if (slot === 'cover' && COLOUR.test(v)) card.cover = v;
      else {
        const bytes = jpegBytes(v);
        if (!bytes) throw new Refusal('That picture cannot be used. Try another one.');
        if (this.sql.databaseSize + bytes.byteLength > ALL_STORAGE) throw new Refusal('The server has no room for more pictures.');
        card[slot] = random(16);
        added.push([card[slot], bytes]);
      }
    }
    this.ctx.storage.transactionSync(() => {
      for (const [id, bytes] of added) this.sql.exec('INSERT INTO pictures(id,user,data) VALUES(?,?,?)', id, user, bytes);
      this.sql.exec('INSERT OR REPLACE INTO cards(user,headline,bio,photo,cover) VALUES(?,?,?,?,?)', user, card.headline, card.bio, card.photo, card.cover);
      this.sql.exec('DELETE FROM pictures WHERE user=? AND id<>? AND id<>?', user, card.photo || '', card.cover || '');
    });
    this.push(this.online(), { t: 'card', card: cardOut(card) });
    return { status: 200, data: { card: cardOut(card) } };
  }
  /* friends: both agreed. asked: you are waiting for them. waiting: they are waiting for you. */
  friendship(user) {
    const known = (ids) => [...new Set(ids)].filter((id) => id !== user && this.account(id));
    const rows = this.all('SELECT user, other, agreed FROM friends WHERE user=? OR other=?', user, user);
    const loaded = this.table('profiles').flatMap((p) => (p.account_id === user ? p.friend_ids || []
      : (p.friend_ids || []).includes(user) ? [p.account_id] : []));
    const friends = known([...loaded, ...rows.filter((r) => r.agreed).map((r) => (r.user === user ? r.other : r.user))]);
    const open = (ids) => known(ids).filter((id) => !friends.includes(id));
    return { friends, asked: open(rows.filter((r) => r.user === user).map((r) => r.other)),
      waiting: open(rows.filter((r) => r.other === user).map((r) => r.user)) };
  }
  /* on: ask, or agree when they asked first. off: take back, decline or end. */
  async friend(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    this.throttle(user);
    const other = String(body.id || '');
    if (other === user || !this.account(other)) throw new Refusal('There is no such person.');
    if (!body.on) this.unfriend(user, other);
    else {
      if ([user, other].some((id) => this.account(id).kind !== 'student')) throw new Refusal('Only students can be friends here.');
      if (this.blocked(user, other)) throw new Refusal('You cannot add this person.');
      const now = this.friendship(user);
      if (now.waiting.includes(other)) this.sql.exec('UPDATE friends SET agreed=1 WHERE user=? AND other=?', other, user);
      else if (!now.friends.includes(other)) {
        if (now.asked.length >= MAX_ASKED) throw new Refusal('Too many people have not answered you yet. Take back some requests first.');
        this.sql.exec('INSERT OR IGNORE INTO friends(user,other) VALUES(?,?)', user, other);
      }
    }
    this.tellFriends(user, other);
    return { status: 200, data: this.friendship(user) };
  }
  isLinked(user, other) { return Object.values(this.friendship(user)).some((ids) => ids.includes(other)); }
  unfriend(user, other) {
    this.sql.exec('DELETE FROM friends WHERE (user=? AND other=?) OR (user=? AND other=?)', user, other, other, user);
    /* a friendship that came with the loaded profiles */
    const has = (p, a, b) => p.account_id === a && (p.friend_ids || []).includes(b);
    const profiles = this.table('profiles');
    if (!profiles.some((p) => has(p, user, other) || has(p, other, user))) return;
    const rows = profiles.map((p) => (has(p, user, other) || has(p, other, user)
      ? { ...p, friend_ids: p.friend_ids.filter((id) => id !== user && id !== other) } : p));
    this.ctx.storage.transactionSync(() => this.writeDoc('table:profiles', rows));
    this.tables.set('profiles', rows);
  }
  tellFriends(...users) { for (const u of users) this.push([u], { t: 'friends', ...this.friendship(u) }); }

  /* ── what people share: see shared.js ── */

  /* do: what to change, or nothing to read. The answer is always the person's own view after it. */
  async share(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    const s = this.shared;
    let made;
    if (body.do) this.throttle(user);
    if (body.do === 'post') {
      const bytes = body.picture ? jpegBytes(body.picture) : null;
      if (body.picture && !bytes) throw new Refusal('That picture cannot be used. Try another one.');
      if (bytes && this.sql.databaseSize + bytes.byteLength > ALL_STORAGE) throw new Refusal('The server has no room for more pictures.');
      s.post(user, body, bytes);
    } else if (body.do === 'saveRows') made = s.saveRows(user, body);
    else if (['remove', 'answer', 'mark', 'set', 'enterRoom', 'leaveRoom', 'role'].includes(body.do)) s[body.do](user, body);
    else if (body.do) throw new Refusal('This cannot be shared.');
    return { status: 200, data: { ...s.all(user, body.known), made } };
  }
  newId() { return random(16); }
  /* a code is short, so tries are counted */
  guess(key) { this.attempt(key, 20); }

  /* ── birthdays and phone notifications ── */

  birthdayOf(user) {
    const row = this.one('SELECT md, announce FROM birthdays WHERE user=?', user);
    if (row) return { md: row.md, announce: !!row.announce };
    return { md: this.table('people').find((p) => p.id === user)?.birthday || '', announce: false };
  }
  /* whose birthday it is today, as far as this person may know */
  celebrating(user, day = campusDay()) {
    const dates = datesOn(day);
    return this.all('SELECT user, announce FROM birthdays WHERE md IN (?,?)', dates[0], dates[1] || dates[0])
      .filter((b) => (b.user === user || (b.announce && !this.blocked(user, b.user))) && this.account(b.user))
      .map((b) => { const a = this.account(b.user); return { id: a.id, name: a.name, initials: a.initials }; });
  }
  async birthday(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    if (body.md !== undefined) {
      if (body.md && !goodDate(body.md)) throw new Refusal('That is not a date.');
      /* an empty date is kept as a row, so an uploaded one does not come back */
      this.sql.exec('INSERT OR REPLACE INTO birthdays(user,md,announce) VALUES(?,?,?)', user, body.md ? String(body.md) : '', body.md && body.announce === true ? 1 : 0);
    }
    return { status: 200, data: this.birthdayOf(user) };
  }
  async pushKey() {
    if (!this.readDoc('push:key')) {
      const key = await newPushKey();
      if (!this.readDoc('push:key')) this.writeDoc('push:key', key); /* another request may have been first */
    }
    return this.readDoc('push:key');
  }
  /* {} asks for the public key, {sub} turns a device on, {off: endpoint} turns it off. chats is this device's
     choice about new messages (see the devices table); left out, it stays as it was. */
  async notify(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    if (body.off) this.sql.exec('DELETE FROM devices WHERE endpoint=?', String(body.off));
    let chats = 0;
    if (body.sub) {
      const sub = goodSubscription(body.sub, this.env.PUSH_TEST_ORIGIN);
      if (!sub) throw new Refusal('This browser cannot get notifications from here.');
      const session = await tokenHash(body.token);
      const old = this.one('SELECT chats FROM devices WHERE endpoint=? AND user=?', sub.endpoint, user);
      chats = [0, 1, 2].includes(body.chats) ? body.chats : old ? old.chats : 0;
      this.sql.exec('INSERT OR REPLACE INTO devices(endpoint,user,session,p256dh,auth,at,chats) VALUES(?,?,?,?,?,?,?)',
        sub.endpoint, user, session, sub.p256dh, sub.auth, Date.now(), chats);
      this.sql.exec('DELETE FROM devices WHERE user=? AND endpoint NOT IN (SELECT endpoint FROM devices WHERE user=? ORDER BY at DESC LIMIT ?)', user, user, MAX_DEVICES);
      await this.nextAlarm();
    }
    return { status: 200, data: { key: (await this.pushKey()).pub, chats } };
  }
  pushHour() { return Number(this.env.PUSH_HOUR ?? 9); }
  /* There is one alarm for everything, so it is set for whatever comes first. */
  async nextAlarm() {
    if (!this.one('SELECT 1 AS x FROM devices LIMIT 1')) return;
    const done = this.readDoc('push:day') === campusDay();
    const times = [Math.max(Date.now() + 2000, campusHour(this.pushHour(), done ? 1 : 0)),
      this.one('SELECT min(due) AS t FROM outbox').t, this.one('SELECT min(due) AS t FROM notices').t].filter((t) => t !== null);
    const at = Math.max(Date.now() + 100, Math.min(...times));
    const set = await this.ctx.storage.getAlarm();
    if (set === null || at < set) await this.ctx.storage.setAlarm(at);
  }
  /* Every morning the day's birthdays, and during the day the chats left unread. Sent in batches. */
  async alarm() {
    const day = campusDay();
    if (this.readDoc('push:day') !== day && Date.now() >= campusHour(this.pushHour())) {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM outbox WHERE conv IS NULL'); /* yesterday's news */
        this.sql.exec('DELETE FROM notices WHERE due IS NULL AND told<?', Date.now() - 864e5);
        for (const d of this.all('SELECT endpoint, user FROM devices')) {
          if (!this.account(d.user)) continue;
          const today = this.celebrating(d.user, day), others = today.filter((p) => p.id !== d.user);
          if (others.length < today.length) this.queue(d.endpoint, { title: 'Happy birthday! 🎉', body: 'Everyone at BMU wishes you a wonderful day.', tag: 'birthday-own' });
          if (others.length) this.queue(d.endpoint, { title: 'Birthday today 🎂', body: birthdayText(others.map((p) => p.name)), tag: 'birthday-others' });
        }
        this.writeDoc('push:day', day);
      });
    }
    this.ctx.storage.transactionSync(() => this.queueChats());
    const key = await this.pushKey();
    const batch = this.all('SELECT o.id, o.text, o.tries, o.conv, d.* FROM outbox o JOIN devices d ON d.endpoint=o.endpoint WHERE o.due<=? ORDER BY o.id LIMIT ?', Date.now(), PUSH_BATCH);
    /* counted before sending, so a crash cannot repeat a notification for ever */
    for (const o of batch) this.sql.exec('UPDATE outbox SET tries=tries+1, due=? WHERE id=?', Date.now() + 60000, o.id);
    await Promise.all(batch.map(async (o) => {
      /* read, muted or left since it was queued */
      const stale = o.conv && !this.one('SELECT 1 AS x FROM notices WHERE user=? AND conv=?', o.user, o.conv);
      const result = stale ? 'stale' : await sendPush(o, o.text, key, 'https://bhrmv13.github.io/students-/', o.conv ? 'high' : 'normal');
      if (result === 'gone') this.sql.exec('DELETE FROM devices WHERE endpoint=?', o.endpoint);
      if (result !== 'later' || o.tries + 1 >= PUSH_TRIES) this.sql.exec('DELETE FROM outbox WHERE id=?', o.id);
    }));
    this.sql.exec('DELETE FROM outbox WHERE endpoint NOT IN (SELECT endpoint FROM devices)');
    await this.nextAlarm();
  }
  queue(endpoint, note, conv = null) {
    this.sql.exec('INSERT INTO outbox(endpoint,text,conv) VALUES(?,?,?)', endpoint, JSON.stringify(note), conv);
  }

  /* ── phone notifications for messages ──
     Only chats between people, groups and help desks. The shared campus and class chats would ring all day. */

  /* A message arrived: everyone else's phone rings in a few seconds, unless they read it first. */
  noteUnread(conv, sender) {
    const now = Date.now(), due = now + Number(this.env.NOTICE_MS ?? NOTICE_MS), quiet = Number(this.env.QUIET_MS ?? QUIET_MS);
    const rows = this.all(`INSERT INTO notices(user,conv,due)
      SELECT user, conv, ? FROM members WHERE conv=? AND user<>? AND muted IS NOT 1 AND user IN (SELECT user FROM devices WHERE chats>0)
      ON CONFLICT(user,conv) DO UPDATE SET due=max(excluded.due, told+?) WHERE due IS NULL RETURNING user`, due, conv, sender, quiet);
    if (rows.length) this.rings = true;
  }
  unnote(user, conv) { this.sql.exec('DELETE FROM notices WHERE user=? AND conv=?', user, conv); }
  /* somebody using the portal right now sees new messages there */
  looking(user) {
    return this.sockets().some(([ws, a]) => a.user === user && a.look &&
      Date.now() - Math.max(a.look, Number(this.ctx.getWebSocketAutoResponseTimestamp(ws)) || 0) < AWAY_MS);
  }
  queueChats() {
    const now = Date.now();
    for (const n of this.all('SELECT user, conv FROM notices WHERE due<=?', now)) {
      const note = this.looking(n.user) ? null : this.chatNote(n.user, n.conv);
      if (!note) { this.unnote(n.user, n.conv); continue; }
      for (const d of this.all('SELECT d.endpoint, d.chats, s.expires FROM devices d LEFT JOIN sessions s ON s.token=d.session WHERE d.user=? AND d.chats>0', n.user)) {
        this.queue(d.endpoint, note(d.chats === 2, d.expires > now), n.conv);
      }
      this.sql.exec('UPDATE notices SET due=NULL, told=? WHERE user=? AND conv=?', now, n.user, n.conv);
    }
  }
  /* What to say about a chat, or null when there is nothing to say: a function of whether this device
     shows the words, and whether the person is still signed in there. */
  chatNote(user, conv) {
    const m = this.one('SELECT m.from_seq, m.last_read, m.muted, c.kind, c.title FROM members m JOIN convs c ON c.id=m.conv WHERE m.user=? AND m.conv=?', user, conv);
    if (!m || m.muted || m.kind === 'room' || !this.account(user) || !this.dmOpen(user, conv)) return null;
    const rows = this.all(`SELECT m.sender, m.text, f.name, f.type FROM messages m LEFT JOIN files f ON f.id=m.file
      WHERE m.conv=? AND m.seq>? AND m.sender<>? AND m.deleted=0 AND m.sender NOT IN (SELECT other FROM blocks WHERE user=?)
      ORDER BY m.seq DESC LIMIT 100`, conv, Math.max(m.last_read, m.from_seq), user, user);
    if (!rows.length) return null;
    const last = rows[0], name = (id) => this.account(id)?.name || 'Someone';
    const [, first, student] = conv.split(':');
    const from = m.kind === 'group' ? m.title : m.kind === 'dm' ? name(last.sender)
      : student === user ? this.desks().find((d) => d.id === first)?.title || 'Help desk' : name(student);
    const words = last.text || (/^image\//.test(last.type || '') ? '📷 Photo' : '📎 ' + (last.name || 'File'));
    const many = rows.length > 1 ? (rows.length > 99 ? '99+' : rows.length) + ' new messages' : 'New message';
    const tag = 'chat-' + conv;
    return (show, signedIn) => !signedIn
      ? { title: "Students' BMU", body: 'You have new messages. Sign in to read them.', tag: 'chat-signed-out' }
      : { title: from + (show && rows.length > 1 ? ' (' + (rows.length > 99 ? '99+' : rows.length) + ')' : ''),
        body: show ? Array.from((m.kind === 'group' ? name(last.sender).split(' ')[0] + ': ' : '') + words).slice(0, 200).join('') : many, tag, conv };
  }
  /* ── class timetable ── */

  /* One group's week, no more than a quarter of an hour behind EduPage while EduPage answers. */
  async timetable(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    let copy = this.readDoc('timetable');
    if (!copy || Date.now() - copy.at > Number(this.env.TIMETABLE_FRESH_MS ?? FRESH_MS)) {
      /* everybody who asks meanwhile waits for the same answer */
      this.reading = this.reading || this.refreshTimetable().finally(() => { this.reading = null; });
      await this.reading;
      copy = this.readDoc('timetable');
    }
    if (!copy) return { status: 200, data: { at: null, groups: [], classes: [] } };
    return { status: 200, data: { at: copy.at, groups: groupNames(copy.lessons), classes: classesOf(copy.lessons, body.group) } };
  }
  /* When EduPage does not answer, the last copy stays and it is left alone for two minutes. */
  async refreshTimetable() {
    if (Date.now() < (this.timetableRest || 0)) return;
    try {
      const lessons = await readTimetable(this.env.TIMETABLE_ORIGIN || TIMETABLE_PAGE, campusDay());
      this.ctx.storage.transactionSync(() => this.writeDoc('timetable', { at: Date.now(), lessons }));
    } catch (e) {
      this.timetableRest = Date.now() + 2 * 60000;
      console.warn('timetable: ' + e.message);
    }
  }

  /* One working document per organisation, such as the clubs coordinator's spreadsheet. */
  async desk(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    const org = String(body.org || '');
    const table = (t) => this.table(t);
    /* it names people and holds private notes, so looking takes the same level as changing it */
    if (org === 'student' || !holds(table, user, org, 2)) throw new Refusal('Only a moderator or a leader there can open this.');
    const name = 'desk:' + org;
    if (body.doc !== undefined) {
      if (body.doc !== null && (typeof body.doc !== 'object' || JSON.stringify(body.doc).length > MAX_DOC)) throw new Refusal('That is too large to keep.');
      this.ctx.storage.transactionSync(() => this.writeDoc(name, body.doc));
    }
    return { status: 200, data: { doc: this.readDoc(name) } };
  }
  load(tables) {
    const { error, tables: clean } = cleanUpload(tables, (id) => ID_RE.test(id));
    if (error) throw new Refusal(error);
    this.ctx.storage.transactionSync(() => { for (const [t, rows] of Object.entries(clean)) this.writeDoc('table:' + t, rows); });
    this.tables.clear();
    this.roles.dropLeavers();
    this.openRooms();
    /* somebody taken off the list is signed out now, not when their session ends */
    for (const s of this.all('SELECT user FROM sessions UNION SELECT user FROM devices')) if (!this.account(s.user)) this.dropSessions(s.user);
    return Object.fromEntries(Object.entries(clean).map(([t, rows]) => [t, rows.length]));
  }

  /* ── accounts ── */

  async api(path, body, ip, ua) {
    try {
      if (path === 'join') return await this.join(body, ip, ua);
      if (path === 'login') return await this.login(body, ip, ua);
      if (path === 'logout') return await this.logout(body);
      if (path === 'data') return await this.data(body, ua);
      if (path === 'nonce') return { status: 200, data: { nonce: await makeNonce(this.nonceSecret()) } };
      if (path === 'devices') return await this.signedInDevices(body);
      if (path === 'check') return await this.check(body, ip);
      if (path === 'password') return await this.changePassword(body, ip);
      if (path === 'desk') return await this.desk(body);
      if (path === 'birthday') return await this.birthday(body);
      if (path === 'timetable') return await this.timetable(body);
      if (path === 'profile') return await this.profile(body);
      if (path === 'friend') return await this.friend(body);
      if (path === 'shared') return await this.share(body);
      if (path === 'push') return await this.notify(body);
      return await this.admin(path, body, ip);
    } catch (e) {
      if (e instanceof Refusal) return { status: 400, data: { error: e.message } };
      throw e;
    }
  }

  /* Counted before the secret is checked, so parallel guesses cannot slip past the limit. */
  attempt(key, max) {
    const now = Date.now();
    const row = this.one('SELECT n, until FROM attempts WHERE key=?', key);
    const live = row && row.until > now;
    if (live && row.n >= max) throw new Refusal('Too many tries. Please wait 15 minutes.');
    this.sql.exec('INSERT OR REPLACE INTO attempts(key,n,until) VALUES(?,?,?)',
      key, live ? row.n + 1 : 1, live ? row.until : now + 15 * 60000);
  }
  guard(kind, id, ip) {
    this.sql.exec('DELETE FROM attempts WHERE until<?', Date.now());
    this.attempt('ip:' + kind + ':' + ip, 300); /* a campus can share one address */
    this.attempt(kind + ':' + id + ':' + ip, 8);
    if (id) this.attempt(kind + ':' + id, 100); /* guesses spread over many addresses */
  }

  /* Telling a new person to use their join code also tells a stranger that the ID is waiting
     to join. So it is said only so often to one address, and unknown IDs count too. After
     that the answer is the ordinary one, and nobody is locked out. */
  mayHint(ip) {
    try { this.attempt('hint:' + ip, 40); return true; } catch (e) { return false; }
  }

  adminKey() {
    const k = String(this.env.ADMIN_KEY || '');
    if (k.length < 20) throw new Refusal('The server has no admin key yet. Set ADMIN_KEY to at least 20 characters.');
    return k;
  }
  /* A code is derived from the admin key, so there is no list of codes to leak. Resetting
     a student raises the epoch, which makes their old code useless. */
  async joinCode(id) {
    const epoch = this.one('SELECT epoch FROM resets WHERE id=?', id)?.epoch || 0;
    const key = await crypto.subtle.importKey('raw', enc.encode(this.adminKey()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('join:' + id + ':' + epoch)));
    const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789X';
    const s = [...mac.slice(0, 12)].map((b) => abc[b & 31]).join('');
    return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
  }

  async admin(path, body, ip) {
    this.guard('admin', '', ip);
    if (!same(await sha256(String(body.key || '')), await sha256(this.adminKey()))) throw new Refusal('That admin key is not right.');
    this.sql.exec('DELETE FROM attempts WHERE key=?', 'admin::' + ip);
    if (path === 'admin/load') return { status: 200, data: { loaded: this.load(body.tables) } };
    if (path === 'admin/leftovers') {
      const left = this.leftovers();
      if (!Array.isArray(body.ids)) return { status: 200, data: { ids: left } };
      const ids = body.ids.map(String);
      if (!ids.length || ids.some((id) => !left.includes(id))) throw new Refusal('That list has changed. Nothing was deleted. Look at it again.');
      this.ctx.storage.transactionSync(() => ids.forEach((id) => this.forget(id)));
      return { status: 200, data: { deleted: ids } };
    }
    if (path === 'admin/codes') {
      const waiting = this.table('accounts').filter((a) => a.login_enabled !== false && !this.joined(a.id));
      const people = [];
      for (const a of waiting) people.push({ id: a.id, name: a.name, kind: a.kind, code: await this.joinCode(a.id) });
      return { status: 200, data: { people, joined: this.one('SELECT count(*) AS n FROM users').n } };
    }
    if (path === 'admin/roles') return { status: 200, data: this.roles.list() };
    if (path === 'admin/role') { this.roles.change(null, body); return { status: 200, data: this.roles.list() }; }
    const id = String(body.id || '').toLowerCase();
    if (!ID_RE.test(id)) throw new Refusal('A BMU ID is one letter then six digits.');
    if (!this.account(id)) throw new Refusal('No account has that ID. Load the accounts first.');
    if (path === 'admin/reset') {
      this.sql.exec('INSERT INTO resets(id,epoch) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET epoch=epoch+1', id);
      this.sql.exec('DELETE FROM users WHERE id=?', id);
      this.dropSessions(id);
    }
    return { status: 200, data: { id, code: await this.joinCode(id), joined: this.joined(id) } };
  }

  joined(id) { return !!this.one('SELECT 1 AS x FROM users WHERE id=?', id); }

  async join(body, ip, ua) {
    const id = String(body.id || '').toLowerCase();
    const password = String(body.password || '');
    if (!ID_RE.test(id)) throw new Refusal('A BMU ID is one letter then six digits.');
    this.goodPassword(password);
    this.guard('join', id, ip);
    const pub = await this.deviceKey(body);
    const given = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!same(given, (await this.joinCode(id)).replace(/-/g, ''))) throw new Refusal('That join code is not right for this ID.');
    if (!this.account(id)) throw new Refusal('That join code is not right for this ID.');
    const salt = random(16);
    const hash = await hashPassword(password, salt);
    /* checked after the last await: nothing can run between this and the insert */
    if (this.joined(id)) throw new Refusal('This ID has already joined. Sign in with your password.');
    this.sql.exec('INSERT INTO users(id,salt,hash,created) VALUES(?,?,?,?)', id, salt, hash, Date.now());
    return { status: 200, data: { token: await this.newSession(id, ua, pub) } };
  }

  async login(body, ip, ua) {
    const id = String(body.id || '').toLowerCase();
    if (!ID_RE.test(id)) throw new Refusal('A BMU ID is one letter then six digits.');
    this.guard('login', id, ip);
    const pub = await this.deviceKey(body);
    /* the same answer, after the same work, whether the ID is unknown, new or behind the other door */
    const known = await this.rightPassword(id, body.password);
    const kind = this.account(id)?.kind;
    if (!known || !kind || (body.door && body.door !== kind)) {
      const error = 'That ID and password do not match. First time here? Use your join code.';
      const isNew = !this.joined(id) && this.mayHint(ip) && kind && (!body.door || body.door === kind);
      return { status: 400, data: isNew ? { error, join: true } : { error } };
    }
    this.sql.exec('DELETE FROM attempts WHERE key IN (?,?)', 'login:' + id + ':' + ip, 'login:' + id);
    return { status: 200, data: { token: await this.newSession(id, ua, pub) } };
  }
  goodPassword(p) {
    if (p.length < 8 || p.length > 200) throw new Refusal('Use a password of at least 8 characters.');
    if (!/\p{L}/u.test(p) || !/[0-9]/.test(p)) throw new Refusal('Include at least one letter and one number.');
  }
  async rightPassword(id, password) {
    const u = this.one('SELECT salt, hash FROM users WHERE id=?', id);
    const hash = await hashPassword(String(password || '').slice(0, 200), u ? u.salt : 'nobody');
    return !!u && same(hash, u.hash);
  }
  /* asked again before a console opens, in case the screen was left unlocked */
  async check(body, ip) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    this.guard('check', user, ip);
    if (!(await this.rightPassword(user, body.password))) throw new Refusal('That password is not right.');
    this.sql.exec('DELETE FROM attempts WHERE key IN (?,?)', 'check:' + user + ':' + ip, 'check:' + user);
    return { status: 200, data: { ok: true } };
  }
  async changePassword(body, ip) {
    const { status, data } = await this.check(body, ip);
    if (status !== 200) return { status, data };
    const next = String(body.next || '');
    this.goodPassword(next);
    const keep = await tokenHash(body.token);
    const user = await this.session(body.token);
    if (!user) return SIGNED_OUT;
    const salt = random(16);
    const hash = await hashPassword(next, salt);
    this.sql.exec('UPDATE users SET salt=?, hash=? WHERE id=?', salt, hash, user);
    this.dropSessions(user, keep); /* anyone else signed in as them is out */
    return { status: 200, data: { ok: true } };
  }

  /* An up-to-date portal sends the public half of a key its browser made and will not hand out.
     An older copy sends none, and its sign-in works as before. */
  async deviceKey(body) {
    if (body.pub === undefined) return null;
    if (!(await goodPublicKey(body.pub))) throw new Refusal('This browser could not sign in. Reload the page and try again.');
    return body.pub;
  }
  nonceSecret() {
    if (!this.nonceKey) {
      this.nonceKey = this.readDoc('nonce:key');
      if (!this.nonceKey) this.writeDoc('nonce:key', this.nonceKey = newNonceKey());
    }
    return this.nonceKey;
  }
  async newSession(id, ua, pub) {
    /* the k tells the portal that this token needs a proof with it */
    const token = (pub ? 'k' : '') + random(32);
    const hash = await sha256(token);
    this.sql.exec('DELETE FROM sessions WHERE expires<?', Date.now());
    const now = Date.now();
    this.sql.exec('INSERT INTO sessions(token,user,expires,device,started,seen,pub) VALUES(?,?,?,?,?,?,?)',
      hash, id, now + SESSION_MS, deviceName(ua), now, now, pub);
    this.enterRooms(id);
    return token;
  }
  /* works without the proof: the most a copied token can do is end itself */
  async logout(body) {
    this.endSession(await tokenHash(body.token));
    return { status: 200, data: { ok: true } };
  }
  endSession(hash) {
    this.sql.exec('DELETE FROM sessions WHERE token=?', hash);
    this.sql.exec('DELETE FROM devices WHERE session=?', hash); /* a session that only ran out keeps its notifications */
    for (const [ws, a] of this.sockets()) if (a.session === hash) ws.close(4001, 'signed out');
  }
  /* {} lists the devices this person is signed in on, {out: id} signs one out, {all: true} every one.
     Tabs of one browser share its key, so they are one device. */
  async signedInDevices(body) {
    const user = await this.signedIn(body.token);
    if (!user) return SIGNED_OUT;
    if (body.all === true) { this.dropSessions(user); return { status: 200, data: { ok: true } }; }
    const mine = await tokenHash(body.token);
    const rows = [];
    for (const s of this.all('SELECT * FROM sessions WHERE user=? AND expires>? ORDER BY seen DESC', user, Date.now())) {
      rows.push({ ...s, id: (await sha256('device:' + (s.pub || s.token))).slice(0, 24) });
    }
    if (body.out !== undefined) {
      const gone = rows.filter((s) => s.id === body.out);
      gone.forEach((s) => this.endSession(s.token));
      return { status: 200, data: { ok: true } };
    }
    const open = new Set(this.sockets().map(([, a]) => a.session));
    const devices = new Map();
    for (const s of rows) {
      const d = devices.get(s.id) || { id: s.id, name: s.device || 'Unknown device', started: null, seen: null, here: false, active: false };
      d.started = d.started && s.started ? Math.min(d.started, s.started) : d.started || s.started;
      d.seen = Math.max(d.seen || 0, s.seen || 0) || null;
      d.here ||= s.token === mine;
      d.active ||= open.has(s.token);
      devices.set(s.id, d);
    }
    return { status: 200, data: { devices: [...devices.values()].sort((a, b) => b.here - a.here || b.active - a.active || b.seen - a.seen) } };
  }
  /* sign-ins whose account is no longer in the accounts table */
  leftovers() {
    const known = new Set(this.table('accounts').map((a) => a.id));
    return this.all('SELECT id FROM users ORDER BY id').map((u) => u.id).filter((id) => !known.has(id));
  }
  /* Deletes a sign-in and everything it wrote. A chat goes too once nobody is left in it. */
  forget(id) {
    this.dropSessions(id);
    this.shared.forget(id);
    this.roles.forget(id);
    for (const f of this.all('SELECT id FROM files WHERE owner=?', id)) this.dropFile(f.id);
    this.sql.exec('DELETE FROM reactions WHERE user=? OR seq IN (SELECT seq FROM messages WHERE sender=?)', id, id);
    this.sql.exec('DELETE FROM messages WHERE sender=?', id);
    const convs = this.all('SELECT c.id, c.kind, c.owner FROM members m JOIN convs c ON c.id=m.conv WHERE m.user=?', id);
    this.sql.exec('DELETE FROM members WHERE user=?', id);
    this.sql.exec('DELETE FROM notices WHERE user=?', id);
    for (const c of convs) {
      const rest = this.members(c.id);
      if (!rest.length && c.kind !== 'room') this.dropConv(c.id);
      else if (c.kind === 'group' && c.owner === id) this.sql.exec('UPDATE convs SET owner=? WHERE id=?', rest[0], c.id);
    }
    for (const t of ['blocks', 'friends']) this.sql.exec(`DELETE FROM ${t} WHERE user=? OR other=?`, id, id);
    for (const [t, col] of [['birthdays', 'user'], ['cards', 'user'], ['pictures', 'user'], ['resets', 'id'], ['users', 'id']]) this.sql.exec(`DELETE FROM ${t} WHERE ${col}=?`, id);
  }
  dropConv(conv) {
    this.sql.exec('DELETE FROM reactions WHERE seq IN (SELECT seq FROM messages WHERE conv=?)', conv);
    for (const f of this.all('SELECT id FROM files WHERE conv=?', conv)) this.dropFile(f.id);
    this.sql.exec('DELETE FROM messages WHERE conv=?', conv);
    this.sql.exec('DELETE FROM notices WHERE conv=?', conv);
    this.sql.exec('DELETE FROM convs WHERE id=?', conv);
  }
  dropSessions(id, keep = '') {
    this.sql.exec('DELETE FROM sessions WHERE user=? AND token<>?', id, keep);
    this.sql.exec('DELETE FROM devices WHERE user=? AND session<>?', id, keep);
    for (const [ws, a] of this.sockets()) if (a.user === id && a.session !== keep) ws.close(4001, 'signed out');
  }

  /* A desk answers students: each gets a private chat with it, shared by the staff who hold level 2 there. */
  desks() { return this.table('conversations').filter((c) => c.audience === 'support' && c.desk_org); }
  deskStaff(d) { return this.table('org_members').filter((m) => m.org_id === d.desk_org && m.level >= 2).map((m) => m.account_id); }
  /* the shared chats: a class, by its member rows, or the whole campus */
  roomsOf(id) {
    if (this.account(id)?.kind !== 'student') return [];
    const mine = new Set(this.table('conversation_members').filter((m) => m.account_id === id).map((m) => m.conversation_id));
    return this.table('conversations').filter((c) => c.category !== 'personal' &&
      (c.audience === 'everyone' || (c.audience === 'members' && mine.has(c.id)))).map((c) => c.id);
  }
  enterRooms(id) {
    const desks = this.desks().filter((d) => this.deskStaff(d).includes(id)).map((d) => d.id);
    /* support chats follow the staff list both ways: new staff see them, former staff do not */
    for (const r of this.all("SELECT m.conv FROM members m JOIN convs c ON c.id=m.conv WHERE m.user=? AND c.kind='support' AND c.owner<>?", id, id)) {
      if (!desks.includes(r.conv.split(':')[1])) this.sql.exec('DELETE FROM members WHERE user=? AND conv=?', id, r.conv);
    }
    for (const d of desks) {
      this.sql.exec("INSERT OR IGNORE INTO members(user,conv) SELECT ?, id FROM convs WHERE kind='support' AND id>=? AND id<?", id, `support:${d}:`, `support:${d};`);
    }
    const rooms = this.roomsOf(id);
    for (const r of this.all("SELECT m.conv FROM members m JOIN convs c ON c.id=m.conv WHERE m.user=? AND c.kind='room'", id)) {
      if (!rooms.includes(r.conv)) this.sql.exec('DELETE FROM members WHERE user=? AND conv=?', id, r.conv);
    }
    for (const conv of rooms) {
      if (this.one('SELECT 1 AS x FROM members WHERE user=? AND conv=?', id, conv)) continue;
      this.sql.exec('INSERT OR IGNORE INTO convs(id,kind,created) VALUES(?,?,?)', conv, 'room', Date.now());
      this.sql.exec('INSERT INTO members(user,conv,last_read) VALUES(?,?,?)', id, conv, this.lastSeq(conv));
    }
  }

  /* After a change of position or class: puts the person in the shared chats they now belong to and takes them
     out of the others, also on the pages they have open. */
  syncRooms(id) {
    const list = () => this.all('SELECT conv FROM members WHERE user=?', id).map((r) => r.conv);
    const before = list();
    this.ctx.storage.transactionSync(() => this.enterRooms(id));
    const after = list();
    for (const conv of before) if (!after.includes(conv)) this.push([id], { t: 'gone', conv });
    for (const conv of after) if (!before.includes(conv)) this.push([id], { t: 'conv', conv: this.view(id, conv) });
  }
  openRooms() {
    for (const r of this.all("SELECT DISTINCT m.user FROM members m JOIN convs c ON c.id=m.conv WHERE c.kind IN ('room','support') UNION SELECT user FROM sessions")) this.syncRooms(r.user);
    this.shared.tell('role');
  }

  /* ── connections ── */

  async fetch() {
    const now = Date.now();
    for (const [ws, a] of this.sockets()) if (!a.user && now - a.opened > 20000) ws.close(4002, 'no sign-in');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ opened: now });
    return new Response(null, { status: 101, webSocket: client });
  }
  sockets() {
    return this.ctx.getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN)
      .map((ws) => [ws, ws.deserializeAttachment() || {}]);
  }
  online(except) {
    const s = new Set();
    for (const [ws, a] of this.sockets()) if (a.user && ws !== except) s.add(a.user);
    return s;
  }
  push(users, data, except) {
    const set = new Set(users);
    const text = JSON.stringify(data);
    for (const [ws, a] of this.sockets()) {
      if (a.user && ws !== except && set.has(a.user)) try { ws.send(text); } catch { /* closing */ }
    }
  }

  async webSocketMessage(ws, raw) {
    let m = null;
    try { if (typeof raw === 'string' && raw.length <= 20000) m = JSON.parse(raw); } catch { /* below */ }
    if (!m || typeof m !== 'object') return ws.close(4003, 'bad message');
    const a = ws.deserializeAttachment() || {};
    if (m.t === 'auth') return this.auth(ws, a, m);
    if (!a.user) return ws.close(4001, 'sign in first');
    if (a.expires < Date.now()) return ws.close(4001, 'session ended');
    const op = OPS[m.t];
    if (!op) return;
    try {
      this.throttle(a.user);
      this.ctx.storage.transactionSync(() => op.call(this, a.user, m, ws));
      if (this.rings) { this.rings = false; await this.nextAlarm(); }
    } catch (e) {
      if (!(e instanceof Refusal)) console.error(e);
      if (['typing', 'read', 'look', 'mute'].includes(m.t)) return; /* nothing the person asked for */
      ws.send(JSON.stringify({ t: 'error', op: m.t, cid: typeof m.cid === 'string' ? m.cid : undefined,
        conv: typeof m.conv === 'string' ? m.conv : undefined,
        error: e instanceof Refusal ? e.message : 'Something went wrong. Please try again.' }));
    }
  }
  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }

  throttle(user) {
    const now = Date.now();
    const r = this.rate.get(user);
    if (!r || now > r.until) { this.rate.set(user, { n: 1, until: now + 10000 }); return; }
    if (++r.n > 60) throw new Refusal('You are going too fast. Wait a few seconds.');
  }

  async auth(ws, a, m) {
    if (a.user) return;
    const s = await this.sessionRow(m.token);
    if (!s) return ws.close(4001, 'session ended');
    const wasOnline = this.online(ws).has(s.user);
    ws.serializeAttachment({ user: s.user, session: s.token, expires: s.expires, opened: a.opened });
    this.enterRooms(s.user);
    const online = this.online();
    const peers = this.peers(s.user);
    ws.send(JSON.stringify({
      t: 'hello', me: s.user,
      convs: this.all('SELECT conv FROM members WHERE user=?', s.user).map((r) => this.view(s.user, r.conv)),
      online: peers.filter((p) => online.has(p)),
      blocked: this.all('SELECT other FROM blocks WHERE user=?', s.user).map((r) => r.other),
    }));
    if (!wasOnline) this.push(peers, { t: 'presence', user: s.user, on: true });
  }
  left(ws) {
    const a = ws.deserializeAttachment() || {};
    if (a.user && !this.online(ws).has(a.user)) this.push(this.peers(a.user), { t: 'presence', user: a.user, on: false }, ws);
  }

  /* ── reading ── */

  /* the people whose presence you may see: anyone you share a 1:1 or a group with */
  peers(user) {
    return this.all(`SELECT DISTINCT b.user FROM members a JOIN convs c ON c.id=a.conv JOIN members b ON b.conv=a.conv
      WHERE a.user=? AND c.kind<>'room' AND b.user<>?
        AND NOT EXISTS(SELECT 1 FROM blocks WHERE (user=a.user AND other=b.user) OR (user=b.user AND other=a.user))`, user, user).map((r) => r.user);
  }
  members(conv) { return this.all('SELECT user FROM members WHERE conv=?', conv).map((r) => r.user); }
  lastSeq(conv) { return this.one('SELECT max(seq) AS s FROM messages WHERE conv=?', conv).s || 0; }
  member(user, conv) {
    const m = this.one('SELECT m.from_seq, m.last_read, m.muted, c.kind, c.title, c.owner FROM members m JOIN convs c ON c.id=m.conv WHERE m.user=? AND m.conv=?',
      user, String(conv));
    if (!m) throw new Refusal('You are not in this chat.');
    return m;
  }
  msg(row) {
    const out = { seq: row.seq, conv: row.conv, from: row.sender, at: row.at };
    if (row.deleted) { out.deleted = true; return out; }
    out.text = row.text;
    if (row.edited) out.edited = true;
    if (row.file) out.file = this.one('SELECT id, name, type, size, w, h FROM files WHERE id=?', row.file);
    const re = {};
    for (const r of this.all('SELECT emoji, user FROM reactions WHERE seq=?', row.seq)) (re[r.emoji] ||= []).push(r.user);
    if (Object.keys(re).length) out.re = re;
    if (row.reply) {
      const q = this.one('SELECT m.sender, m.text, m.deleted, f.name FROM messages m LEFT JOIN files f ON f.id=m.file WHERE m.seq=?', row.reply);
      if (q) out.reply = { seq: row.reply, from: q.sender, text: q.deleted ? '' : (q.text || '📎 ' + q.name).slice(0, 160) };
    }
    return out;
  }
  page(user, conv, before, limit = PAGE) {
    const m = this.member(user, conv);
    const rows = this.all('SELECT * FROM messages WHERE conv=? AND seq>? AND seq<? ORDER BY seq DESC LIMIT ?',
      conv, m.from_seq, before, limit + 1);
    const more = rows.length > limit;
    return { msgs: rows.slice(0, limit).reverse().map((r) => this.shown(this.msg(r), m.from_seq)), more };
  }
  /* a quote must not show a newcomer something said before they arrived */
  shown(msg, fromSeq) {
    if (msg.reply && msg.reply.seq <= fromSeq) msg.reply = { ...msg.reply, text: '' };
    return msg;
  }
  view(user, conv) {
    const m = this.member(user, conv);
    const last = this.one('SELECT * FROM messages WHERE conv=? AND seq>? ORDER BY seq DESC LIMIT 1', conv, m.from_seq);
    const out = {
      id: conv, kind: m.kind, title: m.title, owner: m.owner, last_read: m.last_read, muted: m.muted === null ? null : !!m.muted,
      unread: this.one('SELECT count(*) AS n FROM (SELECT 1 FROM messages WHERE conv=? AND seq>? AND sender<>? AND deleted=0 LIMIT 100)',
        conv, Math.max(m.last_read, m.from_seq), user).n,
      last: last ? this.shown(this.msg(last), m.from_seq) : null,
    };
    if (m.kind !== 'room') {
      out.reads = {};
      for (const r of this.all('SELECT user, last_read FROM members WHERE conv=?', conv)) out.reads[r.user] = r.last_read;
      if (m.kind === 'dm') out.joined = conv.split(':').slice(1).every((id) => this.joined(id));
    }
    return out;
  }

  /* ── writing ── */

  /* 'dm:<a>:<b>' with the ids in order, so both sides name the same chat */
  openDm(user, conv) {
    const ids = conv.split(':').slice(1);
    const other = ids.find((x) => x !== user);
    if (ids.length !== 2 || !ids.includes(user) || !other || !ids.every((x) => ID_RE.test(x)) || ids[0] > ids[1]) {
      throw new Refusal('You are not in this chat.');
    }
    if (this.one('SELECT 1 AS x FROM convs WHERE id=?', conv)) return false;
    if (!this.account(other)) throw new Refusal('There is no such person.');
    this.sql.exec('INSERT INTO convs(id,kind,owner,created) VALUES(?,?,?,?)', conv, 'dm', user, Date.now());
    for (const id of ids) this.sql.exec('INSERT INTO members(user,conv) VALUES(?,?)', id, conv);
    return true;
  }
  /* 'support:<desk>:<student>': the student opens it, and the desk's staff are in it */
  openSupport(user, conv) {
    const [, desk, student] = conv.split(':');
    if (this.one('SELECT 1 AS x FROM convs WHERE id=?', conv)) return false;
    const d = this.desks().find((x) => x.id === desk);
    if (conv !== `support:${desk}:${user}` || student !== user || !d) throw new Refusal('You are not in this chat.');
    this.sql.exec('INSERT INTO convs(id,kind,owner,created) VALUES(?,?,?,?)', conv, 'support', user, Date.now());
    for (const id of new Set([user, ...this.deskStaff(d)])) this.sql.exec('INSERT INTO members(user,conv) VALUES(?,?)', id, conv);
    return true;
  }
  blocked(a, b) { return !!this.one('SELECT 1 AS x FROM blocks WHERE (user=? AND other=?) OR (user=? AND other=?)', a, b, b, a); }
  /* A block closes the 1:1 chat both ways. It says the same to either side. */
  dmOpen(user, conv) {
    if (!conv.startsWith('dm:')) return true;
    return !this.blocked(user, conv.split(':').slice(1).find((x) => x !== user) || '');
  }
  needOpen(user, conv) { if (!this.dmOpen(user, conv)) throw new Refusal('You cannot message this person.'); }

  /* ── files ── */

  async session(token) {
    const s = await this.sessionRow(token);
    return s && s.user;
  }
  /* What the portal sends as its token is "token" or "token.nonce.signature". A session that began with
     a device key needs the second form, so a copied token opens nothing on another device. */
  async sessionRow(sent) {
    const [token, nonce, sig] = String(sent || '').split('.');
    const hash = await sha256(token);
    const find = () => this.one('SELECT token, user, expires, seen, pub FROM sessions WHERE token=? AND expires>?', hash, Date.now());
    let s = find();
    if (s && s.pub) s = (await proven(this.nonceSecret(), s.pub, token, nonce, sig)) ? find() : null; /* it may have ended meanwhile */
    if (s && Date.now() - (s.seen || 0) > SEEN_MS) this.sql.exec('UPDATE sessions SET seen=? WHERE token=?', Date.now(), hash);
    return s;
  }
  dropFile(id) {
    this.sql.exec('DELETE FROM file_parts WHERE file=?', id);
    this.sql.exec('DELETE FROM files WHERE id=?', id);
  }
  /* Stored first and attached by the message that names it; what is never attached goes after a day. */
  async putFile(token, meta, bytes) {
    const user = await this.session(token);
    if (!user) return { status: 401, data: { error: 'Please sign in again.' } };
    try {
      this.throttle(user);
      if (!bytes.byteLength || bytes.byteLength > MAX_FILE) throw new Refusal('A file can be up to 5 MB.');
      for (const f of this.all('SELECT id FROM files WHERE owner=? AND seq IS NULL AND at<?', user, Date.now() - 864e5)) this.dropFile(f.id);
      const used = this.one('SELECT coalesce(sum(size),0) AS n FROM files WHERE owner=?', user).n;
      if (used + bytes.byteLength > USER_FILES) throw new Refusal('You have used your 50 MB for files. Delete some messages with files first.');
      if (this.sql.databaseSize + bytes.byteLength > ALL_STORAGE) throw new Refusal('The messenger has no room for more files.');
      const id = random(16);
      const name = String(meta.name).replace(/[\u0000-\u001f\u007f/\\\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 100) || 'file';
      const type = /^[\w.+-]{1,60}\/[\w.+-]{1,80}$/.test(meta.type) ? meta.type : 'application/octet-stream';
      const side = (v) => { const n = Math.floor(Number(v)); return n > 0 && n < 20000 ? n : null; };
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('INSERT INTO files(id,conv,owner,name,type,size,w,h,at) VALUES(?,?,?,?,?,?,?,?,?)',
          id, String(meta.conv).slice(0, 80), user, name, type, bytes.byteLength, side(meta.w), side(meta.h), Date.now());
        for (let n = 0; n * PART < bytes.byteLength; n++) {
          this.sql.exec('INSERT INTO file_parts(file,n,data) VALUES(?,?,?)', id, n, bytes.slice(n * PART, (n + 1) * PART));
        }
      });
      return { status: 200, data: { id } };
    } catch (e) {
      if (e instanceof Refusal) return { status: 400, data: { error: e.message } };
      throw e;
    }
  }
  async getFile(token, id) {
    const user = await this.session(token);
    if (!user) return { status: 401, data: { error: 'Please sign in again.' } };
    /* pictures on the Media page: for everyone who can sign in */
    const shared = this.account(user) && this.table('media_files').find((x) => x.id === id);
    if (shared) return { status: 200, bytes: Uint8Array.from(atob(shared.data), (c) => c.charCodeAt(0)).buffer };
    /* profile pictures: the same */
    const pic = this.account(user) && this.one('SELECT data FROM pictures WHERE id=?', id);
    if (pic) return { status: 200, bytes: pic.data };
    const posted = this.account(user) && this.shared.picture(user, id);
    if (posted) return { status: 200, bytes: posted };
    /* only someone who can see the message can have its file */
    const f = this.one(`SELECT f.size FROM files f JOIN members m ON m.conv=f.conv AND m.user=? WHERE f.id=? AND f.seq>m.from_seq`, user, id);
    if (!f) return { status: 404, data: { error: 'This file is not available.' } };
    const out = new Uint8Array(f.size);
    let at = 0;
    for (const p of this.sql.exec('SELECT data FROM file_parts WHERE file=? ORDER BY n', id)) { out.set(new Uint8Array(p.data), at); at += p.data.byteLength; }
    return { status: 200, bytes: out.buffer };
  }

  own(user, seq) {
    const row = this.one('SELECT * FROM messages WHERE seq=?', Number(seq) || 0);
    if (!row || row.sender !== user || row.deleted) throw new Refusal('You can only change your own messages.');
    this.member(user, row.conv);
    return row;
  }
  update(seq) {
    const msg = this.msg(this.one('SELECT * FROM messages WHERE seq=?', seq));
    this.sendMsg(msg, 'upd');
  }
  /* to everyone who may see it, with quotes trimmed for newcomers */
  sendMsg(msg, t, except) {
    const from = new Map(this.all('SELECT user, from_seq FROM members WHERE conv=?', msg.conv).map((r) => [r.user, r.from_seq]));
    const whole = JSON.stringify({ t, msg });
    for (const [ws, a] of this.sockets()) {
      const seq = from.get(a.user);
      if (ws === except || seq === undefined || msg.seq <= seq) continue;
      const cut = msg.reply && msg.reply.seq <= seq;
      try { ws.send(cut ? JSON.stringify({ t, msg: this.shown({ ...msg }, seq) }) : whole); } catch { /* closing */ }
    }
  }
  text(v) {
    const s = String(v ?? '').trim();
    if (!s) throw new Refusal('Write something first.');
    if (s.length > MAX_TEXT) throw new Refusal('That message is too long. The limit is ' + MAX_TEXT + ' characters.');
    return s;
  }
  title(v) {
    const s = String(v ?? '').trim().slice(0, 60);
    if (!s) throw new Refusal('Give the group a name.');
    return s;
  }
  ids(list) { return [...new Set(Array.isArray(list) ? list.map(String) : [])].filter((x) => ID_RE.test(x)); }
  group(user, conv, ownerOnly) {
    const m = this.member(user, conv);
    if (m.kind !== 'group') throw new Refusal('This is not a group you can change.');
    if (ownerOnly && m.owner !== user) throw new Refusal('Only the person who runs the group can do that.');
    return m;
  }
  refresh(conv) {
    for (const u of this.members(conv)) this.push([u], { t: 'conv', conv: this.view(u, conv) });
  }
}

/* What a signed-in student can ask for. Each runs in one transaction. */
const OPS = {
  send(user, m, ws) {
    const conv = String(m.conv || '');
    const cid = String(m.cid || '').slice(0, 64);
    if (!cid) throw new Refusal('Bad message.');
    /* a resend after a dropped connection must not post twice */
    const dup = this.one('SELECT * FROM messages WHERE sender=? AND cid=?', user, cid);
    if (dup) return ws.send(JSON.stringify({ t: 'ack', cid, msg: this.msg(dup) }));
    const file = m.file ? this.one('SELECT id FROM files WHERE id=? AND owner=? AND conv=? AND seq IS NULL', String(m.file), user, conv) : null;
    if (m.file && !file) throw new Refusal('That file did not arrive. Please attach it again.');
    const text = file && !String(m.text ?? '').trim() ? '' : this.text(m.text);
    this.needOpen(user, conv);
    const fresh = (conv.startsWith('dm:') && this.openDm(user, conv)) || (conv.startsWith('support:') && this.openSupport(user, conv));
    const me = this.member(user, conv);
    let reply = null;
    if (m.reply) {
      const q = this.one('SELECT conv FROM messages WHERE seq=?', Number(m.reply) || 0);
      if (q && q.conv === conv && m.reply > me.from_seq) reply = Number(m.reply);
    }
    const row = this.one('INSERT INTO messages(conv,sender,cid,text,reply,at,file) VALUES(?,?,?,?,?,?,?) RETURNING *',
      conv, user, cid, text, reply, Date.now(), file ? file.id : null);
    if (file) this.sql.exec('UPDATE files SET seq=? WHERE id=?', row.seq, file.id);
    this.sql.exec('UPDATE members SET last_read=? WHERE user=? AND conv=?', row.seq, user, conv);
    const msg = this.msg(row);
    if (fresh) {
      this.refresh(conv);
      /* a first message is also the first time these two may see each other's presence */
      const online = this.online();
      for (const u of this.members(conv)) for (const p of this.members(conv)) {
        if (u !== p) this.push([u], { t: 'presence', user: p, on: online.has(p) });
      }
    }
    ws.send(JSON.stringify({ t: 'ack', cid, msg: this.shown({ ...msg }, me.from_seq) }));
    this.sendMsg(msg, 'msg', ws);
    this.unnote(user, conv); /* writing counts as reading */
    if (me.kind !== 'room') this.noteUnread(conv, user);
  },
  history(user, m, ws) {
    const conv = String(m.conv || '');
    const before = Number(m.before) || Number.MAX_SAFE_INTEGER;
    ws.send(JSON.stringify({ t: 'history', conv, before: m.before || null,
      ...this.page(user, conv, before, m.far ? 200 : PAGE) })); /* far: walking back to a search result */
  },
  search(user, m, ws) {
    const conv = String(m.conv || '');
    const q = String(m.q || '').trim().toLowerCase().slice(0, 100);
    const me = this.member(user, conv);
    const hits = [];
    if (q) {
      /* filtered here because SQLite's LIKE ignores case for Latin letters only */
      for (const r of this.sql.exec('SELECT m.*, f.name FROM messages m LEFT JOIN files f ON f.id=m.file WHERE m.conv=? AND m.seq>? AND m.deleted=0 ORDER BY m.seq DESC LIMIT 5000', conv, me.from_seq)) {
        if ((r.text + '\n' + (r.name || '')).toLowerCase().includes(q)) hits.push(r);
        if (hits.length === 30) break;
      }
    }
    ws.send(JSON.stringify({ t: 'found', conv, q: String(m.q || ''), msgs: hits.map((r) => this.shown(this.msg(r), me.from_seq)) }));
  },
  edit(user, m) {
    const row = this.own(user, m.seq);
    this.needOpen(user, row.conv);
    const text = this.text(m.text);
    if (text === row.text) return;
    this.sql.exec('UPDATE messages SET text=?, edited=1 WHERE seq=?', text, row.seq);
    this.update(row.seq);
  },
  del(user, m) {
    const row = this.own(user, m.seq);
    this.sql.exec("UPDATE messages SET text='', file=NULL, deleted=1 WHERE seq=?", row.seq);
    if (row.file) this.dropFile(row.file);
    this.sql.exec('DELETE FROM reactions WHERE seq=?', row.seq);
    this.update(row.seq);
  },
  react(user, m) {
    const row = this.one('SELECT conv, deleted FROM messages WHERE seq=?', Number(m.seq) || 0);
    if (!row || row.deleted || !EMOJI.includes(m.emoji)) return;
    if (this.member(user, row.conv).from_seq >= m.seq) return;
    this.needOpen(user, row.conv);
    if (m.on) this.sql.exec('INSERT OR IGNORE INTO reactions(seq,user,emoji) VALUES(?,?,?)', m.seq, user, m.emoji);
    else this.sql.exec('DELETE FROM reactions WHERE seq=? AND user=? AND emoji=?', m.seq, user, m.emoji);
    this.update(m.seq);
  },
  read(user, m) {
    const conv = String(m.conv || '');
    const me = this.member(user, conv);
    const seq = Math.min(Number(m.seq) || 0, this.lastSeq(conv));
    if (seq <= me.last_read) return;
    this.sql.exec('UPDATE members SET last_read=? WHERE user=? AND conv=?', seq, user, conv);
    this.unnote(user, conv);
    this.push(me.kind === 'room' || !this.dmOpen(user, conv) ? [user] : this.members(conv), { t: 'read', conv, user, seq });
  },
  /* whether this window is in front of somebody: see looking() */
  look(user, m, ws) { ws.serializeAttachment({ ...ws.deserializeAttachment(), look: m.on ? Date.now() : 0 }); },
  mute(user, m) {
    const conv = String(m.conv || ''), on = !!m.on;
    if (!this.one('UPDATE members SET muted=? WHERE user=? AND conv=? RETURNING 1 AS x', on ? 1 : 0, user, conv)) return;
    if (on) this.unnote(user, conv);
    this.push([user], { t: 'muted', conv, on });
  },
  typing(user, m) {
    const conv = String(m.conv || '');
    if (conv.startsWith('dm:') && !this.one('SELECT 1 AS x FROM convs WHERE id=?', conv)) return;
    this.member(user, conv);
    if (!this.dmOpen(user, conv)) return;
    this.push(this.members(conv).filter((u) => u !== user), { t: 'typing', conv, user });
  },
  block(user, m) {
    const other = String(m.user || '');
    if (!ID_RE.test(other) || other === user) return;
    if (m.on) this.sql.exec('INSERT OR IGNORE INTO blocks(user,other) VALUES(?,?)', user, other);
    else this.sql.exec('DELETE FROM blocks WHERE user=? AND other=?', user, other);
    this.push([user], { t: 'blocked', user: other, on: !!m.on });
    if (m.on && this.isLinked(user, other)) { this.unfriend(user, other); this.tellFriends(user, other); }
    const online = this.online(), on = this.peers(user).includes(other);
    this.push([user], { t: 'presence', user: other, on: on && online.has(other) });
    this.push([other], { t: 'presence', user, on });
  },
  group(user, m, ws) {
    const title = this.title(m.title);
    const ids = this.ids(m.members).filter((x) => x !== user);
    if (ids.some((x) => this.blocked(user, x) || !this.account(x))) throw new Refusal('Someone you picked cannot be added.');
    if (!ids.length) throw new Refusal('Pick at least one person for the group.');
    if (ids.length >= MAX_GROUP) throw new Refusal('A group can have up to ' + MAX_GROUP + ' people.');
    const conv = 'g:' + random(12);
    this.sql.exec('INSERT INTO convs(id,kind,title,owner,created) VALUES(?,?,?,?,?)', conv, 'group', title, user, Date.now());
    for (const id of [user, ...ids]) this.sql.exec('INSERT INTO members(user,conv) VALUES(?,?)', id, conv);
    this.refresh(conv);
    ws.send(JSON.stringify({ t: 'made', conv }));
  },
  gadd(user, m) {
    const conv = String(m.conv || '');
    this.group(user, conv, true);
    const now = this.members(conv);
    const ids = this.ids(m.members).filter((x) => !now.includes(x));
    if (ids.some((x) => this.blocked(user, x) || !this.account(x))) throw new Refusal('Someone you picked cannot be added.');
    if (now.length + ids.length > MAX_GROUP) throw new Refusal('A group can have up to ' + MAX_GROUP + ' people.');
    const from = this.lastSeq(conv);
    for (const id of ids) this.sql.exec('INSERT INTO members(user,conv,from_seq,last_read) VALUES(?,?,?,?)', id, conv, from, from);
    this.refresh(conv);
  },
  gremove(user, m) {
    const conv = String(m.conv || '');
    const id = String(m.user || '');
    this.group(user, conv, true);
    if (id === user) return;
    this.sql.exec('DELETE FROM members WHERE user=? AND conv=?', id, conv);
    this.push([id], { t: 'gone', conv });
    this.refresh(conv);
  },
  grename(user, m) {
    const conv = String(m.conv || '');
    this.group(user, conv, true);
    this.sql.exec('UPDATE convs SET title=? WHERE id=?', this.title(m.title), conv);
    this.refresh(conv);
  },
  gleave(user, m) {
    const conv = String(m.conv || '');
    const g = this.group(user, conv, false);
    this.sql.exec('DELETE FROM members WHERE user=? AND conv=?', user, conv);
    const rest = this.members(conv);
    if (!rest.length) this.dropConv(conv);
    else if (g.owner === user) this.sql.exec('UPDATE convs SET owner=? WHERE id=?', rest[0], conv);
    this.push([user], { t: 'gone', conv });
    this.refresh(conv);
  },
};
