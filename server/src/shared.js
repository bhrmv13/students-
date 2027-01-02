/* What people share through the portal: requests to a desk, listings, votes, uploads, club pages, food.
   Four tables hold all of it.
     posts     something a person wrote. KINDS says who reads it and which desk answers.
     marks     one person's small answer to one thing: a vote, a joined club, a seat, a best score.
     settings  what a console changes for everybody: the week on show, the stock, the text of a club's page.
     rows      what an office keeps on its student page (lists.js). doc is null for a row it took away.
   The page is only a view: a row that may not be read is never sent. */
import { cleanRow, keeps, LISTS, MAX_ROWS, realDay } from './lists.js';
import { CLUBS, holds, mayGive, OFFICES, rosterFor } from './roles.js';

export const SHARED_SQL = `
  CREATE TABLE IF NOT EXISTS posts(
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT, desk TEXT, at INTEGER NOT NULL, doc TEXT NOT NULL,
    status TEXT, by TEXT, done INTEGER);  -- the answer: what, who, when
  CREATE INDEX IF NOT EXISTS posts_kind ON posts(kind, at);
  CREATE INDEX IF NOT EXISTS posts_owner ON posts(owner, kind);
  CREATE TABLE IF NOT EXISTS post_pictures(id TEXT PRIMARY KEY, post TEXT NOT NULL, data BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS marks(
    kind TEXT NOT NULL, item TEXT NOT NULL, user TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(kind, item, user)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS marks_user ON marks(user);
  CREATE TABLE IF NOT EXISTS settings(org TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(org, key)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS list_rows(
    list TEXT NOT NULL, id TEXT NOT NULL, org TEXT NOT NULL, doc TEXT, by TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(list, id)) WITHOUT ROWID;
`;

/* fields: the longest text each may hold; the ones in need may not be empty.
   see: 'all', 'desk' (the desk and the writer), 'answered' (the same, and everyone once it is approved),
        'own', 'friends' or 'room'.
   desk: who answers, or null when the writer names the office. Reading what was sent to a desk takes level 2.
   keep: how many one person may have. Past that, 'roll' drops the oldest instead of refusing. */
export const KINDS = {
  lost_found: { see: 'all', desk: 'helpdesk', fields: { type: 5, title: 80, category: 30, location: 80, date: 10, description: 500, contact: 100 },
    need: ['type', 'title', 'location'], hush: ['contact'], answers: ['Resolved'], keep: 30 },
  listing: { see: 'all', desk: 'su', fields: { title: 80, price: 30, condition: 30, category: 20, description: 500 }, need: ['title', 'price'], answers: [], keep: 30 },
  request: { see: 'desk', desk: null, fields: { what: 20, item: 80, title: 120, detail: 300 }, need: ['what', 'title'], answers: ['Confirmed', 'Declined'], keep: 60 },
  feedback: { see: 'desk', desk: 'su', fields: { category: 30, text: 1000 }, need: ['text'], answers: ['Read'], keep: 60, anonymous: true },
  study_feedback: { see: 'desk', desk: 'newspaper', fields: { item: 80, title: 160, text: 1000 }, need: ['item', 'text'], answers: ['Read'], keep: 60 },
  proposal: { see: 'desk', desk: 'clubs', fields: { name: 80, category: 30, reason: 1000 }, need: ['name'], answers: ['Approved', 'Declined'], keep: 20 },
  track: { see: 'all', desk: 'podcast', fields: { title: 80, artist: 80, note: 200 }, need: ['title', 'artist'], answers: ['Played', 'Declined'], keep: 30 },
  radio_chat: { see: 'all', desk: 'podcast', fields: { text: 300 }, need: ['text'], answers: [], keep: 50, roll: true },
  revision: { see: 'all', desk: 'su', fields: { scope: 20, target: 120, topic: 300 }, need: ['target'], answers: ['Scheduled', 'Declined'], keep: 30 },
  film: { see: 'all', desk: 'movie', fields: { title: 100, year: 4, why: 300 }, need: ['title'], answers: ['Declined'], keep: 10 },
  media: { see: 'answered', desk: 'media', fields: { caption: 200, album: 60, width: 5, height: 5 }, need: [], answers: ['Approved', 'Declined'], keep: 60, picture: true },
  club_post: { see: 'all', desk: null, fields: { text: 1000 }, need: ['text'], answers: [], keep: 200, desksOnly: true },
  event: { see: 'own', desk: null, fields: { title: 120, date: 10, time: 5, place: 120 }, need: ['title', 'date'], answers: [], keep: 300 },
  cv: { see: 'own', desk: null, fields: { text: 8000 }, need: ['text'], answers: [], keep: 1, roll: true },
  place: { see: 'friends', desk: null, fields: { place: 40 }, need: ['place'], answers: [], keep: 1, roll: true, hours: 3 },
  room: { see: 'room', desk: null, fields: { name: 80, theme: 30, open: 3 }, need: ['name'], answers: [], keep: 10, hours: 48 },
};
/* most: the largest value. one: a new item takes the place of the old one. best: only a higher value counts. */
export const MARKS = {
  vote: { most: 1 }, film: { most: 1, one: true }, club: { most: 1, zero: true }, seat: { most: 1 }, job: { most: 1 },
  rating: { most: 5 }, quiz: { most: 200, best: true }, room: { most: 100000, zero: true }, seen: { most: 1 },
};
/* what a console may change: org, then the key, and the access level it takes */
const SETTINGS = {
  canteen: [[/^live_week$/, 3], [/^(out|stock):[\w-]{1,60}$/, 2]],
  cafeteria: [[/^(cafe|stock):[\w-]{1,60}$/, 2]],
  clubs: [[/^club:[\w-]{1,60}$/, 2]],
};
/* what the text of a club's page may hold, and how long */
const CLUB_PAGE = { schedule: 120, location: 120, description: 600 };
const ITEM = /^[\w.:|-]{1,100}$/;
const SERVICES = ['helpdesk', 'sports', 'lrc', 'su', 'volunteers', 'career', 'wellbeing'];
const MAX_MARKS = 2000;
const NEWEST = 300;
const HOUR = 3600000;

/* how many a request for tickets is for: its title begins "3 × " */
const ticketsIn = (doc) => Math.min(10, Math.max(1, parseInt(doc.title, 10) || 1));

export class Shared {
  constructor(campus, Refusal) { this.c = campus; this.Refusal = Refusal; this.listsAt = null; }
  no(text) { throw new this.Refusal(text); }
  holds(user, org, level) { return holds((t) => this.c.table(t), user, org, level); }

  /* ── reading ── */

  maySee(user, r, friends) {
    const k = KINDS[r.kind];
    if (r.owner === user || k.see === 'all') return true;
    if (k.see === 'own') return false;
    if (k.see === 'friends') return (friends || this.c.friendship(user).friends).includes(r.owner);
    if (k.see === 'room') return JSON.parse(r.doc).open === 'yes' || !!this.c.one("SELECT 1 FROM marks WHERE kind='room' AND item=? AND user=?", r.id, user);
    return (k.see === 'answered' && r.status === 'Approved') || (!!r.desk && this.holds(user, r.desk, 2));
  }
  out(user, r) {
    const k = KINDS[r.kind], doc = JSON.parse(r.doc);
    if (r.owner !== user && !(r.desk && this.holds(user, r.desk, 2))) for (const f of k.hush || []) delete doc[f];
    return { id: r.id, kind: r.kind, owner: r.owner, desk: r.desk, at: r.at, doc, status: r.status, by: r.by, done: r.done,
      ...(r.note && (r.owner === user || (r.desk && this.holds(user, r.desk, 2))) ? { note: r.note } : {}) };
  }
  fresh(r) { const h = KINDS[r.kind]?.hours; return !!KINDS[r.kind] && (!h || r.at > Date.now() - h * HOUR); }
  /* Everything this person may see. known: the version of the office lists the page already has; they are long
     and seldom change, so they are left out while it is the same. */
  all(user, known) {
    const friends = this.c.friendship(user).friends;
    const posts = Object.keys(KINDS).flatMap((kind) => this.c.all('SELECT * FROM posts WHERE kind=? ORDER BY at DESC LIMIT ?', kind, NEWEST * 4)
      .filter((r) => this.fresh(r) && this.maySee(user, r, friends)).slice(0, NEWEST).map((r) => this.out(user, r)));
    const counts = {}, mine = {};
    for (const m of this.c.all("SELECT kind, item, COUNT(*) AS n, SUM(value) AS sum FROM marks WHERE kind IN ('vote','film','club','seat','rating','quiz') AND value>0 GROUP BY kind, item")) {
      (counts[m.kind] ||= {})[m.item] = m.kind === 'rating' ? { n: m.n, sum: m.sum } : m.n;
    }
    for (const m of this.c.all('SELECT kind, item, value FROM marks WHERE user=?', user)) (mine[m.kind] ||= {})[m.item] = m.value;
    const orgs = this.c.table('org_members').filter((m) => m.level >= 2 && this.c.account(m.account_id)).map((m) => m.org_id);
    /* who may read the stock is part of it, because positions change while the page is open */
    const at = this.version() + OFFICES.filter((o) => this.holds(user, o)).map((o) => ':' + o).join('');
    return { ...(known === at ? {} : { lists: this.lists(user) }), listsAt: at, sold: this.sold(), seats: this.seats(user),
      posts, counts, mine, taken: this.taken(), scores: this.scores(), rooms: this.rooms(posts), members: this.clubMembers(user),
      staffed: [...new Set(orgs)], settings: this.settings(user),
      team: rosterFor((t) => this.c.table(t), user), gives: this.gives(user), leads: this.leads(user) };
  }
  /* where this person may manage people, and up to which level */
  gives(user) {
    const out = {}, table = (t) => this.c.table(t);
    for (const org of [...OFFICES, ...CLUBS]) { const most = mayGive(table, user, org); if (most) out[org] = most; }
    return out;
  }
  /* the clubs office names the leads of clubs, so it sees who they are without being on each roster */
  leads(user) {
    return this.holds(user, 'clubs', 2) ? this.c.table('org_members').filter((m) => m.level === 3 && CLUBS.includes(m.org_id)) : [];
  }
  role(user, b) { this.c.roles.change(user, b); }
  /* times that are taken, without saying by whom; a booking is at most a week ahead */
  taken() {
    return this.c.all("SELECT doc FROM posts WHERE kind='request' AND desk='sports' AND (status IS NULL OR status='Confirmed') AND at>?", Date.now() - 14 * 24 * HOUR)
      .map((r) => JSON.parse(r.doc)).filter((d) => d.what === 'booking').map((d) => d.item);
  }
  /* tickets reserved so far, by event */
  sold() {
    const out = {};
    for (const r of this.c.all("SELECT doc FROM posts WHERE kind='request' AND desk='su' AND (status IS NULL OR status='Confirmed')")) {
      const d = JSON.parse(r.doc);
      if (d.what === 'ticket' && d.item) out[d.item] = (out[d.item] || 0) + ticketsIn(d);
    }
    return out;
  }
  /* who registered for a revision session, for the union that runs them */
  seats(user) {
    const out = {};
    if (this.holds(user, 'su', 2)) for (const m of this.c.all("SELECT item, user FROM marks WHERE kind='seat' AND value>0")) if (this.c.account(m.user)) (out[m.item] ||= []).push(m.user);
    return out;
  }
  /* changes with every change to a list */
  version() {
    if (!this.listsAt) this.listsAt = this.c.newId().slice(0, 12);
    return this.listsAt;
  }
  lists(user) {
    const out = {};
    for (const r of this.c.all('SELECT list, id, org, doc, at FROM list_rows ORDER BY at')) {
      const l = LISTS[r.list];
      if (!l || (l.own && !this.holds(user, r.org))) continue;
      (out[r.list] ||= []).push({ id: r.id, org: r.org, at: r.at, doc: r.doc && JSON.parse(r.doc) });
    }
    return out;
  }
  scores() {
    return this.c.all("SELECT user AS account_id, SUM(value) AS points FROM marks WHERE kind='quiz' GROUP BY user ORDER BY points DESC LIMIT 100")
      .filter((r) => this.c.account(r.account_id));
  }
  rooms(posts) {
    const out = {};
    for (const p of posts) if (p.kind === 'room') out[p.id] = this.c.all("SELECT user, value AS points FROM marks WHERE kind='room' AND item=? ORDER BY value DESC", p.id);
    return out;
  }
  /* who joined a club: for the people who run it, and the clubs office */
  clubMembers(user) {
    const out = {}, office = this.holds(user, 'clubs', 2);
    for (const m of this.c.all("SELECT item, user FROM marks WHERE kind='club' AND value>0")) {
      if (this.c.account(m.user) && (office || this.holds(user, m.item, 2))) (out[m.item] ||= []).push(m.user);
    }
    return out;
  }
  settings(user) {
    const out = {};
    for (const s of this.c.all('SELECT org, key, value FROM settings')) {
      if (s.key.startsWith('stock:') && !this.holds(user, s.org)) continue; /* the store room is the kitchen's own business */
      (out[s.org] ||= {})[s.key] = JSON.parse(s.value);
    }
    return out;
  }

  /* ── telling the others ── */

  /* Everyone online is told that something changed and asks for their own view of it. */
  tell(kind, r) {
    const online = [...this.c.online()];
    this.c.push(r ? online.filter((u) => r.owner === u || this.maySee(u, r)) : online, { t: 'shared', kind });
  }

  /* ── writing ── */

  post(user, b, bytes) {
    const k = Object.hasOwn(KINDS, b.kind) ? KINDS[b.kind] : null;
    if (!k) this.no('This cannot be shared.');
    if (!bytes !== !k.picture) this.no(k.picture ? 'Choose a photo first.' : 'A picture does not belong here.');
    const doc = {};
    for (const [f, max] of Object.entries(k.fields)) {
      const v = String(b.doc?.[f] ?? '').trim();
      if (v.length > max) this.no('That is too long. The limit is ' + max + ' characters.');
      if (!v && k.need.includes(f)) this.no('Something required is still empty.');
      if (v) doc[f] = v;
    }
    let desk = k.desk;
    if (b.kind === 'request') {
      desk = String(b.desk || '');
      if (!SERVICES.includes(desk)) this.no('This office does not take requests here.');
      if (doc.item && !ITEM.test(doc.item)) this.no('This request is not in the right form.');
    }
    if (k.desksOnly) {
      desk = String(b.desk || '');
      if (!this.holds(user, desk, 3)) this.no('Only a lead can publish here.');
    } else if (this.c.account(user).kind !== 'student') this.no('Only students can send this.');
    if (doc.date && !/^\d{4}-\d\d-\d\d$/.test(doc.date)) this.no('That date is not in the right form.');
    if (b.kind === 'lost_found' && !['Lost', 'Found'].includes(doc.type)) this.no('Say whether it was lost or found.');
    if (doc.date && !realDay(doc.date)) this.no('That day does not exist.');
    if (doc.what === 'ticket') this.roomFor(doc);
    if (doc.what === 'booking' && this.taken().includes(doc.item)) this.no('Somebody has just taken this time. Choose another one.');
    const mine = this.c.all('SELECT id, status FROM posts WHERE owner=? AND kind=? ORDER BY at DESC', user, b.kind);
    /* the oldest answered one makes room; only open ones can be too many */
    const gone = k.roll ? mine.slice(k.keep - 1) : mine.length < k.keep ? [] : mine.filter((r) => r.status).slice(-1);
    if (!k.roll && mine.length - gone.length >= k.keep) this.no('You have sent too many of these. Remove an old one first.');
    const nameless = k.anonymous && !!b.anonymous;
    if (nameless) this.c.guess('nameless:' + user); /* it cannot count towards keep */
    const r = { id: this.c.newId(), kind: b.kind, owner: nameless ? null : user, desk, at: Date.now(), doc: JSON.stringify(doc), status: null, by: null, done: null };
    this.c.ctx.storage.transactionSync(() => {
      for (const old of gone) this.drop(old.id);
      this.c.sql.exec('INSERT INTO posts(id,kind,owner,desk,at,doc) VALUES(?,?,?,?,?,?)', r.id, r.kind, r.owner, r.desk, r.at, r.doc);
      if (bytes) this.c.sql.exec('INSERT INTO post_pictures(id,post,data) VALUES(?,?,?)', this.c.newId(), r.id, bytes);
      if (b.kind === 'room') this.setMark('room', r.id, user, 0);
    });
    if (r.desk && k.answers.length) this.tellDesk(r);
    this.tell(r.kind, doc.what === 'booking' ? null : r); /* a taken time is news to everyone */
    return r.id;
  }
  /* An event whose office said how many tickets there are. */
  roomFor(doc, already = 0) {
    const row = this.c.one("SELECT doc FROM list_rows WHERE list='su_tickets' AND id=? AND doc IS NOT NULL", String(doc.item || ''));
    const most = row && JSON.parse(row.doc).capacity, left = most ? most - (this.sold()[doc.item] || 0) + already : Infinity;
    if (ticketsIn(doc) > left) this.no(left > 0 ? 'Only ' + left + ' left.' : 'There are no tickets left.');
  }
  tellDesk(r) {
    const staff = this.c.table('org_members').filter((m) => m.org_id === r.desk && m.level >= 2).map((m) => m.account_id);
    this.c.push(staff.filter((id) => id !== r.owner), { t: 'inbox', desk: r.desk, kind: r.kind });
  }
  row(id) { return this.c.one('SELECT * FROM posts WHERE id=?', String(id || '')) || this.no('This is no longer here.'); }
  drop(id) {
    this.c.sql.exec('DELETE FROM posts WHERE id=?', id);
    this.c.sql.exec('DELETE FROM post_pictures WHERE post=?', id);
    this.c.sql.exec("DELETE FROM marks WHERE item=? AND kind IN ('vote','film','room')", id);
  }
  /* the writer takes it back, or the desk takes it down */
  remove(user, b) {
    const r = this.row(b.id);
    if (r.owner !== user && !(r.desk && this.holds(user, r.desk, 2))) this.no('You cannot remove this.');
    /* the office had already said yes, so it has to hear that nobody is coming */
    if (r.owner === user && r.kind === 'request' && r.status === 'Confirmed') {
      this.c.sql.exec("UPDATE posts SET status='Cancelled', by=?, done=? WHERE id=?", user, Date.now(), r.id);
      this.tellDesk(r);
    } else this.c.ctx.storage.transactionSync(() => this.drop(r.id));
    this.tell(r.kind, r.kind === 'room' || (r.kind === 'request' && r.desk === 'sports') ? null : r); /* who was in a room is gone with it */
  }
  answer(user, b) {
    const r = this.row(b.id);
    if (!r.desk || !this.holds(user, r.desk, 2)) this.no('Only the people who run this can answer.');
    const status = b.status || null, note = String(b.note || '').trim(); /* no status takes the answer back */
    if (status && !KINDS[r.kind].answers.includes(status)) this.no('This is not a possible answer.');
    if (note.length > 300) this.no('That is too long. The limit is 300 characters.');
    if (r.status === 'Cancelled') this.no('The student has cancelled this.');
    /* was: what the page showed. Two people at one desk would otherwise undo each other unseen. */
    if (b.was !== undefined && (b.was || null) !== r.status) this.no('Somebody else at your desk has just changed this. Look at it again.');
    const doc = JSON.parse(r.doc), off = (x) => x === 'Declined';
    if (off(r.status) && !off(status)) { /* what was given back may be gone by now */
      if (doc.what === 'booking' && this.taken().includes(doc.item)) this.no('Somebody else has this time now.');
      if (doc.what === 'ticket') this.roomFor(doc);
    }
    this.c.sql.exec('UPDATE posts SET status=?, by=?, done=?, note=? WHERE id=?', status, status && user, status && Date.now(), status && (note || null), r.id);
    this.tell(r.kind, r.kind === 'request' && r.desk === 'sports' ? null : r);
    if (r.kind === 'media') this.tell('media'); /* now everyone may see it, or no longer */
  }
  setMark(kind, item, user, value) { this.c.sql.exec('INSERT OR REPLACE INTO marks(kind,item,user,value) VALUES(?,?,?,?)', kind, item, user, value); }
  mark(user, b) {
    const m = Object.hasOwn(MARKS, b.kind) ? MARKS[b.kind] : null, item = String(b.item || ''), value = Number(b.value);
    if (!m || !ITEM.test(item) || !Number.isInteger(value) || value < 0 || value > m.most) this.no('This cannot be saved.');
    if (this.c.account(user).kind !== 'student') this.no('Only students can do this.');
    const old = this.c.one('SELECT value FROM marks WHERE kind=? AND item=? AND user=?', b.kind, item, user);
    if (b.kind === 'room' && !old) {
      const r = this.row(item);
      if (r.kind !== 'room' || !this.maySee(user, r)) this.no('This room is private. Ask for its code.');
    }
    if (b.kind === 'seat' && value && !old) {
      const row = this.c.one("SELECT doc FROM list_rows WHERE list='revision_sessions' AND id=? AND doc IS NOT NULL", item);
      if (row && this.c.one("SELECT COUNT(*) AS n FROM marks WHERE kind='seat' AND item=? AND value>0", item).n >= JSON.parse(row.doc).capacity) this.no('This session is full.');
    }
    if (m.best && old && old.value >= value) return;
    if (!old && this.c.one('SELECT COUNT(*) AS n FROM marks WHERE user=?', user).n >= MAX_MARKS) this.no('You have saved too many things.');
    this.c.ctx.storage.transactionSync(() => {
      if (m.one) this.c.sql.exec('DELETE FROM marks WHERE kind=? AND user=?', b.kind, user);
      if (value || m.zero) this.setMark(b.kind, item, user, value);
      else this.c.sql.exec('DELETE FROM marks WHERE kind=? AND item=? AND user=?', b.kind, item, user);
    });
    if (!['job', 'seen'].includes(b.kind)) this.tell(b.kind);
  }
  leaveRoom(user, b) {
    this.c.sql.exec("DELETE FROM marks WHERE kind='room' AND item=? AND user=?", String(b.id || ''), user);
    this.tell('room');
  }
  /* A private room opens with the first six characters of its id, which only its members can see. */
  enterRoom(user, b) {
    const code = String(b.code || '').trim().toLowerCase();
    this.c.guess('room:' + user);
    const r = /^[0-9a-f]{6}$/.test(code) && this.c.all("SELECT * FROM posts WHERE kind='room' AND at>?", Date.now() - 48 * HOUR).find((x) => x.id.startsWith(code));
    if (!r) this.no('No open room has that code.');
    if (!this.c.one("SELECT 1 FROM marks WHERE kind='room' AND item=? AND user=?", r.id, user)) this.setMark('room', r.id, user, 0);
    this.tell('room');
  }
  set(user, b) {
    const org = String(b.org || ''), key = String(b.key || '');
    const rule = (Object.hasOwn(SETTINGS, org) ? SETTINGS[org] : []).find(([re]) => re.test(key));
    if (!rule) this.no('This cannot be changed here.');
    /* a club's own lead may change what its page says, but only the clubs office may hide it */
    const club = org === 'clubs' ? key.slice(5) : '', lead = CLUBS.includes(club) && this.holds(user, club, 3);
    const office = this.holds(user, org, rule[1]);
    if (!office && !lead) this.no('Your access level does not allow this.');
    if (club && b.value) b.value = this.clubPage(b.value, office, key);
    const text = JSON.stringify(b.value ?? null);
    if (text.length > 2000) this.no('That is too long.');
    if (text === 'null') this.c.sql.exec('DELETE FROM settings WHERE org=? AND key=?', org, key);
    else this.c.sql.exec('INSERT OR REPLACE INTO settings(org,key,value) VALUES(?,?,?)', org, key, text);
    this.tell('settings');
  }

  clubPage(sent, office, key) {
    const old = JSON.parse(this.c.one("SELECT value FROM settings WHERE org='clubs' AND key=?", key)?.value || '{}'), page = {};
    for (const [f, max] of Object.entries(CLUB_PAGE)) {
      const v = sent[f] === undefined ? old[f] : String(sent[f] ?? '').trim();
      if (v === undefined) continue;
      if (v.length > max) this.no('That is too long. The limit is ' + max + ' characters.');
      page[f] = v;
    }
    const members = sent.members === undefined ? old.members : sent.members;
    if (members === null || (Number.isInteger(members) && members >= 0 && members < 100000)) page.members = members;
    if (office && sent.hidden !== undefined ? sent.hidden : old.hidden) page.hidden = true;
    return page;
  }

  /* ── an office's own lists ── */

  /* rows: [{id, doc}]. Without an id a row is new; without a doc it is taken away. All of them or none. */
  saveRows(user, b) {
    const list = Object.hasOwn(LISTS, b.list) ? LISTS[b.list] : null, org = String(b.org || '');
    if (!list || !keeps(list, org)) this.no('This list is not kept here.');
    /* counting the store room is an officer's work; what students read is a lead's */
    if (!this.holds(user, org, list.own ? 2 : 3)) this.no('Your access level does not allow this.');
    const sent = Array.isArray(b.rows) ? b.rows : [];
    if (!sent.length || sent.length > 20) this.no('Nothing was sent.');
    const made = [];
    this.c.ctx.storage.transactionSync(() => {
      let n = this.c.one('SELECT COUNT(*) AS n FROM list_rows WHERE list=? AND org=?', b.list, org).n;
      for (const s of sent) {
        const id = s?.id ? String(s.id) : 'own-' + this.c.newId().slice(0, 16);
        if (!ITEM.test(id)) this.no('This is not in the right form.');
        const old = this.c.one('SELECT org FROM list_rows WHERE list=? AND id=?', b.list, id);
        if (old && old.org !== org) this.no('Another office keeps this.');
        if (!old && s?.id && id.startsWith('own-')) this.no('This is no longer here.');
        /* events that came with the portal are the union's */
        if (list.org === '*' && !id.startsWith('own-') && org !== 'su') this.no('Another office keeps this.');
        if (!old && ++n > MAX_ROWS) this.no('This list is full. Remove old rows first.');
        let doc = null;
        if (s.doc) {
          const { error, row } = cleanRow(list, s.doc);
          if (error) this.no(error);
          doc = JSON.stringify(row);
        }
        /* a row of its own goes for good; one that came with the portal has to be remembered as gone */
        if (!doc && id.startsWith('own-')) this.c.sql.exec('DELETE FROM list_rows WHERE list=? AND id=?', b.list, id);
        else this.c.sql.exec(`INSERT INTO list_rows(list,id,org,doc,by,at) VALUES(?,?,?,?,?,?)
          ON CONFLICT(list,id) DO UPDATE SET doc=excluded.doc, by=excluded.by`, b.list, id, org, doc, user, Date.now());
        if (!doc && list.parts) {
          const [part, field] = list.parts;
          for (const x of this.c.all('SELECT id, doc FROM list_rows WHERE list=? AND doc IS NOT NULL', part)) {
            if (JSON.parse(x.doc)[field] === id) this.c.sql.exec('DELETE FROM list_rows WHERE list=? AND id=?', part, x.id);
          }
        }
        if (!doc && list.marks) this.c.sql.exec('DELETE FROM marks WHERE kind=? AND item=?', list.marks, id);
        made.push(id);
      }
    });
    this.listsAt = null;
    this.tell('lists');
    return made;
  }

  picture(user, id) {
    const p = this.c.one('SELECT p.data, r.* FROM post_pictures p JOIN posts r ON r.id=p.post WHERE r.id=?', id);
    return p && this.maySee(user, p) ? p.data : null;
  }
  forget(user) {
    for (const r of this.c.all('SELECT id FROM posts WHERE owner=?', user)) this.drop(r.id);
    this.c.sql.exec('DELETE FROM marks WHERE user=?', user);
  }
}
