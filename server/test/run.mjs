/* Starts the server locally with an empty database and talks to it the way the portal does. */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { b64url, encrypt, goodSubscription, unb64url } from '../src/push.js';
import { birthdayText, campusDay, campusHour, datesOn, goodDate } from '../src/birthdays.js';
import { deviceName, makeNonce, newNonceKey, proven } from '../src/devices.js';
import { cleanUpload, PRIVATE_TABLES } from '../src/private.js';
import { CLUBS, isOrg, OFFICES } from '../src/roles.js';
import { classesOf, groupNames, parseTimetable, schoolYear } from '../src/timetable.js';
import { cleanRow, LISTS } from '../src/lists.js';
import { EDUPAGE, TABLES } from './fixture.js';

const PORT = 8799, BASE = 'http://127.0.0.1:' + PORT, ORIGIN = 'https://bhrmv13.github.io';
const PUSH = 'http://127.0.0.1:8801'; /* stands in for the browsers' push services */
const EDU = 'http://127.0.0.1:8802'; /* stands in for EduPage */
const KEY = 'test-admin-key-not-a-real-one';
const dir = mkdtempSync(join(tmpdir(), 'bmu-'));
const server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--persist-to', dir, '--var', 'ADMIN_KEY:' + KEY,
  '--var', 'PUSH_TEST_ORIGIN:' + PUSH, '--var', 'PUSH_HOUR:0', '--var', 'NOTICE_MS:600', '--var', 'QUIET_MS:2500', '--var', 'TIMETABLE_ORIGIN:' + EDU, '--var', 'TIMETABLE_FRESH_MS:1000'],
  { cwd: new URL('..', import.meta.url), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

const post = async (path, body, origin = ORIGIN) => {
  const r = await fetch(BASE + '/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
class Client {
  constructor(token) {
    this.in = []; this.wait = [];
    this.ws = new WebSocket(BASE.replace('http', 'ws') + '/ws', { headers: { Origin: ORIGIN } });
    this.ws.onopen = () => this.send({ t: 'auth', token });
    this.closed = new Promise((r) => (this.ws.onclose = (e) => r(e.code)));
    this.ws.onmessage = (e) => { this.in.push(JSON.parse(e.data)); this.wait.splice(0).forEach((f) => f()); };
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async next(t, match = () => true) {
    const end = Date.now() + 4000;
    for (;;) {
      const i = this.in.findIndex((m) => m.t === t && match(m));
      if (i >= 0) return this.in.splice(i, 1)[0];
      if (Date.now() > end) throw new Error('no "' + t + '" arrived; got ' + JSON.stringify(this.in).slice(0, 600));
      await new Promise((r) => { this.wait.push(r); setTimeout(r, 200); });
    }
  }
  async quiet(t) {
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(this.in.filter((m) => m.t === t).length, 0, 'unexpected ' + t);
  }
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const [A, T, D] = ['u050001', 'u050012', 'u050019'];
const DM = 'dm:' + A + ':' + T;
const tok = {};
let a, t, d;

const data = (id) => post('data', { token: tok[id] });
const joinAs = async (id) => {
  const { code } = await post('admin/code', { key: KEY, id });
  tok[id] = (await post('join', { id, code, password: 'password-' + id })).token;
  assert.ok(tok[id], id + ' joined');
};

test('the portal and the server agree on what is private', () => {
  const core = readFileSync(new URL('../../assets/js/core.js', import.meta.url), 'utf8');
  const list = core.match(/const PRIVATE_TABLES=\[([\s\S]*?)\]/)[1].match(/\w+/g);
  assert.deepEqual(list.sort(), [...PRIVATE_TABLES].sort());
});
test('only the portal may call it', async () => {
  assert.equal((await post('login', { id: A, password: 'x' }, 'https://evil.example')).status, 403);
});
test('admin key is required for join codes', async () => {
  assert.match((await post('admin/code', { key: 'nope', id: A })).error, /not right/);
  assert.match((await post('admin/codes', { key: 'nope' })).error, /not right/);
  assert.match((await post('admin/load', { key: 'nope', tables: TABLES })).error, /not right/);
});
test('private data is loaded by the owner, without passwords', async () => {
  assert.match((await post('admin/code', { key: KEY, id: A })).error, /No account/);
  assert.match((await post('admin/load', { key: KEY, tables: { secrets: [] } })).error, /no private table/);
  assert.match((await post('admin/load', { key: KEY, tables: { accounts: [{ id: 'bad' }] } })).error, /six digits/);
  const r = await post('admin/load', { key: KEY, tables: TABLES });
  assert.equal(r.loaded.accounts, TABLES.accounts.length - 1, 'the row with no ID is dropped');
  const { people } = await post('admin/codes', { key: KEY });
  assert.deepEqual(people.map((p) => p.id), TABLES.accounts.filter((x) => x.id && x.login_enabled !== false).map((x) => x.id));
});
test('joining needs the code made for that ID', async () => {
  const code = (await post('admin/code', { key: KEY, id: A })).code;
  assert.match((await post('join', { id: T, code, password: 'password-1' })).error, /join code/);
  for (const id of [A, T, D]) {
    const c = (await post('admin/code', { key: KEY, id })).code;
    tok[id] = (await post('join', { id, code: c.toLowerCase(), password: 'password-' + id })).token;
    assert.ok(tok[id]);
    assert.match((await post('join', { id, code: c, password: 'another-one-1' })).error, /already joined/);
  }
});
test('sign in checks the password', async () => {
  assert.match((await post('login', { id: A, password: 'wrong' })).error, /do not match/);
  assert.ok((await post('login', { id: A, password: 'password-' + A })).token);
  const says = async (body) => (await post('login', body)).error;
  const wrong = await says({ id: A, password: 'wrong' });
  assert.equal(await says({ id: 'u040033', password: 'x' }), wrong, 'not joined yet');
  assert.equal(await says({ id: 'z999999', password: 'x' }), wrong, 'no such person');
  assert.equal(await says({ id: A, password: 'password-' + A, door: 'staff' }), wrong, 'the other door');
  assert.equal(await says({ id: A, password: 'the-issued-one' }), wrong, 'a password from the loaded file');
});
test('a bad token is refused', async () => {
  assert.equal(await new Client('nope').closed, 4001);
});
test('messages arrive live, once, with read receipts', async () => {
  a = new Client(tok[A]); t = new Client(tok[T]); d = new Client(tok[D]);
  const h = await a.next('hello'); await t.next('hello'); await d.next('hello');
  assert.deepEqual(h.convs.map((c) => c.id).sort(), ['bmufamily', 'g2301']);
  a.send({ t: 'send', conv: DM, cid: 'c1', text: 'hi <b>Timur</b>' });
  a.send({ t: 'send', conv: DM, cid: 'c1', text: 'hi <b>Timur</b>' });
  const one = await a.next('ack'), two = await a.next('ack');
  assert.equal(one.msg.seq, two.msg.seq);
  const got = await t.next('msg');
  assert.equal(got.msg.text, 'hi <b>Timur</b>');
  await t.quiet('msg'); await d.quiet('msg');
  t.send({ t: 'read', conv: DM, seq: got.msg.seq });
  assert.equal((await a.next('read', (m) => m.user === T)).seq, got.msg.seq);
});
test('a stranger cannot read, write or join a private chat', async () => {
  for (const m of [{ t: 'history' }, { t: 'send', cid: 'x', text: 'x' }, { t: 'search', q: 'hi' }]) {
    d.send({ ...m, conv: DM });
    assert.match((await d.next('error')).error, /not in this chat/);
  }
  a.in = [];
  d.send({ t: 'typing', conv: DM }); d.send({ t: 'read', conv: DM, seq: 99 });
  await a.quiet('typing'); await a.quiet('read');
  d.send({ t: 'send', conv: 'dm:' + T + ':' + A, cid: 'y', text: 'x' });
  assert.match((await d.next('error')).error, /not in this chat/);
});
test('reply, edit, react, delete', async () => {
  a.send({ t: 'history', conv: DM });
  const seq = (await a.next('history')).msgs[0].seq;
  t.send({ t: 'send', conv: DM, cid: 'r1', text: 'Привет, Алекс', reply: seq });
  const r = (await a.next('msg')).msg;
  assert.equal(r.reply.seq, seq);
  a.send({ t: 'edit', seq: r.seq, text: 'hacked' });
  assert.match((await a.next('error')).error, /your own/);
  a.send({ t: 'react', seq: r.seq, emoji: '👍', on: true });
  assert.deepEqual((await t.next('upd')).msg.re, { '👍': [A] });
  a.send({ t: 'search', conv: DM, q: 'привет' });
  assert.equal((await a.next('found')).msgs.length, 1);
  a.in = [];
  t.send({ t: 'edit', seq: r.seq, text: 'Privet' });
  assert.equal((await a.next('upd', (m) => m.msg.edited)).msg.text, 'Privet');
  t.send({ t: 'del', seq: r.seq });
  const gone = (await a.next('upd', (m) => m.msg.deleted)).msg;
  assert.equal(gone.text, undefined);
});
test('groups: newcomers see no earlier messages, only the owner manages', async () => {
  a.send({ t: 'group', title: 'Study', members: [T] });
  const g = (await a.next('made')).conv;
  await t.next('conv', (m) => m.conv.id === g);
  a.send({ t: 'send', conv: g, cid: 'g1', text: 'before' });
  const first = (await t.next('msg')).msg;
  t.send({ t: 'gadd', conv: g, members: [D] });
  assert.match((await t.next('error')).error, /runs the group/);
  a.send({ t: 'gadd', conv: g, members: [D] });
  await d.next('conv', (m) => m.conv.id === g);
  t.send({ t: 'send', conv: g, cid: 'g2', text: 'after', reply: first.seq });
  const seen = (await d.next('msg')).msg;
  assert.equal(seen.reply.text, '', 'the quote is hidden from someone who was not there');
  assert.equal((await a.next('msg')).msg.reply.text, 'before');
  d.send({ t: 'history', conv: g });
  assert.deepEqual((await d.next('history')).msgs.map((m) => m.text), ['after']);
  d.send({ t: 'react', seq: first.seq, emoji: '👍', on: true });
  await a.quiet('upd');
  a.send({ t: 'gremove', conv: g, user: D });
  await d.next('gone');
  d.send({ t: 'history', conv: g });
  assert.match((await d.next('error')).error, /not in this chat/);
  a.send({ t: 'gleave', conv: g });
  assert.equal((await t.next('conv', (m) => m.conv.id === g && m.conv.owner === T)).conv.owner, T);
});
const file = (token, conv, bytes, name = 'photo.png', type = 'image/png') =>
  fetch(`${BASE}/api/file?` + new URLSearchParams({ conv, name, type, w: 40, h: 30 }), { method: 'POST', body: bytes, headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token } })
    .then(async (r) => ({ status: r.status, ...(await r.json()) }));
const download = (token, id) => fetch(BASE + '/api/file/' + id, { headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token } });

test('files reach only the people in the chat, and go with the message', async () => {
  const bytes = new Uint8Array(2.5 * 1024 * 1024).map((_, i) => i * 7);
  const { id } = await file(tok[A], DM, bytes, '../a\u202eb.png');
  assert.equal((await download(tok[T], id)).status, 404, 'not before it is sent');
  t.send({ t: 'send', conv: DM, cid: 'steal', text: '', file: id });
  assert.match((await t.next('error')).error, /did not arrive/);
  a.send({ t: 'send', conv: DM, cid: 'f1', text: '', file: id });
  const m = (await t.next('msg', (x) => x.msg.file)).msg;
  assert.equal(m.file.name, '..ab.png');
  assert.deepEqual([m.file.w, m.file.h, m.file.size], [40, 30, bytes.length]);
  const r = await download(tok[T], id);
  assert.equal(r.headers.get('content-type'), 'application/octet-stream');
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), bytes);
  assert.equal((await download(tok[D], id)).status, 404);
  assert.equal((await download('nope', id)).status, 401);
  assert.equal((await file('nope', DM, bytes)).status, 401);
  assert.equal((await file(tok[A], DM, new Uint8Array(5 * 1024 * 1024 + 1))).status, 413);
  a.send({ t: 'del', seq: m.seq });
  await t.next('upd', (x) => x.msg.deleted);
  assert.equal((await download(tok[T], id)).status, 404);
});
test('blocking closes the chat both ways until it is lifted', async () => {
  t.in = []; a.in = [];
  t.send({ t: 'block', user: A, on: true });
  await t.next('blocked');
  assert.equal((await a.next('presence', (m) => m.user === T)).on, false);
  a.send({ t: 'send', conv: DM, cid: 'b1', text: 'hello?' });
  assert.match((await a.next('error')).error, /cannot message/);
  a.send({ t: 'group', title: 'x', members: [T] });
  assert.match((await a.next('error')).error, /cannot be added/);
  a.send({ t: 'typing', conv: DM });
  await t.quiet('typing'); await t.quiet('msg');
  t.send({ t: 'block', user: A, on: false });
  await t.next('blocked');
  a.send({ t: 'send', conv: DM, cid: 'b2', text: 'hello again' });
  assert.equal((await t.next('msg')).msg.text, 'hello again');
  assert.deepEqual((await data(A)).friendship.friends, [], 'a block ends a friendship');
  await post('admin/load', { key: KEY, tables: { profiles: TABLES.profiles } });
});
test('a desk answers its own students only', async () => {
  const staff = async (id) => {
    const c = (await post('admin/code', { key: KEY, id })).code;
    tok[id] = (await post('join', { id, code: c, password: 'password-' + id })).token;
    const s = new Client(tok[id]);
    return [s, await s.next('hello')];
  };
  const [help] = await staff('s010001');
  const HD = 'support:helpdesk:' + A;
  a.send({ t: 'send', conv: HD, cid: 's1', text: 'I lost my card' });
  assert.equal((await help.next('msg')).msg.text, 'I lost my card');
  help.send({ t: 'send', conv: HD, cid: 's2', text: 'Come to the counter' });
  assert.equal((await a.next('msg', (m) => m.msg.conv === HD)).msg.from, 's010001');
  const [late, hello] = await staff('s010002');
  assert.deepEqual(hello.convs.map((c) => c.id), [HD], 'a colleague sees the chat, and no student rooms');
  const [career, other] = await staff('s040001');
  assert.deepEqual(other.convs, []);
  for (const x of [career, d]) {
    x.send({ t: 'history', conv: HD });
    assert.match((await x.next('error')).error, /not in this chat/);
  }
  d.send({ t: 'send', conv: 'support:toString:' + D, cid: 's3', text: 'x' });
  assert.match((await d.next('error')).error, /not in this chat/);
  for (const x of [help, late, career]) x.ws.close();
});
test('older messages load in pages', async () => {
  /* from two people, to stay under the flood limit */
  for (let i = 0; i < 55; i++) (i % 2 ? d : t).send({ t: 'send', conv: 'bmufamily', cid: 'p' + i, text: 'item ' + i });
  await d.next('ack', (m) => m.cid === 'p53'); await t.next('ack', (m) => m.cid === 'p54');
  a.send({ t: 'history', conv: 'bmufamily' });
  const p1 = await a.next('history');
  assert.equal(p1.msgs.length, 50); assert.equal(p1.more, true);
  a.send({ t: 'history', conv: 'bmufamily', before: p1.msgs[0].seq });
  const p2 = await a.next('history');
  assert.equal(p2.msgs.length, 5); assert.equal(p2.more, false);
});
test('nobody reads private data without signing in', async () => {
  for (const token of [undefined, '', 'nope', { a: 1 }]) assert.equal((await post('data', { token })).status, 401);
});
test('a student gets their own data and only the directory of others', async () => {
  const r = await data(A), text = JSON.stringify(r);
  assert.equal(r.me, A);
  assert.ok(!/password|the-issued-one/.test(text), 'no password anywhere');
  assert.ok(r.tables.accounts.find((x) => x.id === A).residence);
  assert.deepEqual(Object.keys(r.tables.accounts.find((x) => x.id === D)).sort(), ['bmu_id', 'id', 'initials', 'kind', 'name']);
  const person = (id) => r.tables.people.find((x) => x.id === id);
  assert.equal(person(T).birthday, '09-02', 'a friend');
  assert.equal(person(D).birthday, undefined, 'not a friend');
  assert.equal(person(D).phone, undefined, 'a column nobody listed stays on the server');
  assert.deepEqual(r.tables.profiles, [TABLES.profiles[0]]);
  assert.deepEqual(r.counts, {});
  const u = await data(T), other = JSON.stringify(u);
  assert.deepEqual(u.tables.profiles, [{ account_id: A, friend_ids: [T] }]);
  for (const secret of ['+998 90', 'loan of A', 'note to A', 'my card is lost', 'between A and D']) {
    assert.ok(text.includes(secret), 'A sees: ' + secret);
    assert.ok(!other.includes(secret), 'T must not see: ' + secret);
  }
  assert.ok(other.includes('for everyone') && other.includes('hello class'));
});
test('photos on the Media page open for signed-in people only', async () => {
  const id = 'ab'.repeat(16), bytes = new Uint8Array([255, 216, 0, 7]);
  const items = [{ id: 'p1', media_type: 'photo', album: 'Trip', file: id }];
  const load = (tables) => post('admin/load', { key: KEY, tables });
  assert.equal((await load({ media_files: [{ id: 'x', data: 'AAAA' }] })).status, 400);
  assert.equal((await load({ media_files: [{ id, data: '<svg>' }] })).status, 400);
  assert.equal((await load({ media_items: items, media_files: [{ id, data: Buffer.from(bytes).toString('base64') }] })).status, 200);
  const r = await data(A);
  assert.deepEqual(r.tables.media_items, items);
  assert.equal(r.tables.media_files, undefined, 'the pictures are not part of the data');
  assert.equal((await download('nope', id)).status, 401);
  const got = await download(tok[A], id);
  assert.equal(got.status, 200);
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes);
  assert.equal((await load({ media_items: [], media_files: [] })).status, 200);
  assert.equal((await download(tok[A], id)).status, 404, 'gone once it is taken off');
});
test('staff see their desk and their roster, not student chats', async () => {
  const h = await data('s010001'), text = JSON.stringify(h);
  assert.ok(text.includes('my card is lost'));
  for (const no of ['hello class', 'between A and D', '+998 90', 'loan of A']) assert.ok(!text.includes(no), no);
  assert.deepEqual([...new Set(h.tables.org_members.map((m) => m.org_id))], ['helpdesk']);
  const c = await data('s040001');
  assert.ok(!JSON.stringify(c).includes('my card is lost'), 'another desk');
  await joinAs('s060001');
  const k = await data('s060001');
  assert.deepEqual(k.counts, { residents: 2 });
  assert.equal(k.tables.accounts.filter((x) => x.residence).length, 0, 'how many, not who');
});
test('everyone signed in sees the union team, and only its students', async () => {
  const team = [{ id: T, name: 'Tom', role: 'x', initials: 'To' }];
  for (const id of [A, 's010001']) assert.deepEqual((await data(id)).tables.su_team, team);
  assert.ok(!(await data(A)).tables.org_members.some((m) => m.org_id === 'su'), 'the roster itself stays with the union');
});
test('a console document stays with its organisation', async () => {
  const desk = (id, org, doc) => post('desk', { token: tok[id], org, doc });
  await joinAs('s070001'); await joinAs('s070002');
  assert.deepEqual((await desk('s070001', 'clubs', { leader: 'Real Name' })).doc, { leader: 'Real Name' });
  for (const doc of [undefined, null]) assert.match((await desk('s070002', 'clubs', doc)).error, /Only a moderator/, 'a colleague without a position neither reads nor changes it');
  for (const [id, org] of [[A, 'clubs'], ['s010001', 'clubs'], [A, 'student'], [A, 'table:accounts']]) assert.match((await desk(id, org)).error, /Only a moderator/);
  assert.equal((await post('desk', { org: 'clubs' })).status, 401);
  assert.equal((await desk('s070001', 'clubs', null)).doc, null);
});
test('changing the password needs the old one and signs out other devices', async () => {
  const id = 'u040033';
  await joinAs(id);
  const second = (await post('login', { id, password: 'password-' + id })).token;
  assert.match((await post('password', { token: tok[id], password: 'wrong', next: 'new-password-1' })).error, /not right/);
  assert.match((await post('password', { token: tok[id], password: 'password-' + id, next: 'short1' })).error, /at least 8/);
  assert.match((await post('password', { token: tok[id], password: 'password-' + id, next: 'onlyletters' })).error, /one number/);
  assert.equal((await post('password', { token: tok[id], password: 'password-' + id, next: 'new-password-1' })).ok, true);
  assert.equal((await post('data', { token: second })).status, 401);
  assert.equal((await data(id)).me, id);
  assert.match((await post('login', { id, password: 'password-' + id })).error, /do not match/);
  assert.equal((await post('check', { token: tok[id], password: 'new-password-1' })).ok, true);
});
/* a browser with a key of its own, as assets/js/devices.js does it */
class Browser {
  constructor(ua) { this.ua = ua; }
  async call(path, body) {
    const r = await fetch(BASE + '/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'User-Agent': this.ua }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  }
  async signIn(id, password) {
    this.keys ||= await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const pub = b64url(await crypto.subtle.exportKey('raw', this.keys.publicKey));
    return (this.token = (await this.call('login', { id, password, pub })).token);
  }
  async proof(token = this.token, nonce) {
    nonce ||= (await this.call('nonce', {})).nonce;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.keys.privateKey, new TextEncoder().encode('bmu:' + nonce + ':' + token));
    return token + '.' + nonce + '.' + b64url(sig);
  }
}
const PHONE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';
test('a copied sign-in key does not work without the browser it belongs to', async () => {
  const phone = new Browser(PHONE), thief = new Browser(LAPTOP);
  assert.match(await phone.signIn(A, 'password-' + A), /^k/);
  assert.equal((await phone.call('data', { token: await phone.proof() })).me, A);
  await thief.signIn(D, 'password-' + D);
  assert.equal((await thief.call('data', { token: phone.token })).status, 401, 'the token alone');
  assert.equal((await thief.call('data', { token: await thief.proof(phone.token) })).status, 401, 'signed by another key');
  assert.equal((await thief.call('devices', { token: phone.token, all: true })).status, 401);
  const old = b64url(new Uint8Array(32));
  for (const nonce of ['x', Date.now() + '-' + old, Date.now() + 9e8 + '-' + old]) {
    assert.equal((await phone.call('data', { token: await phone.proof(phone.token, nonce) })).status, 401, 'a time the server did not seal');
  }
  assert.equal(await new Client(phone.token).closed, 4001, 'nor for messages');
  const c = new Client(await phone.proof());
  assert.equal((await c.next('hello')).me, A);
  const file = await fetch(BASE + '/api/file/' + '0'.repeat(32), { headers: { Origin: ORIGIN, Authorization: 'Bearer ' + phone.token } });
  assert.equal(file.status, 401, 'nor for files');
  assert.match((await phone.call('login', { id: A, password: 'password-' + A, pub: 'A'.repeat(87) })).error, /could not sign in/);
  await phone.call('logout', { token: phone.token });
  assert.equal(await c.closed, 4001);
  await thief.call('logout', { token: thief.token });
});
test('a sealed time is good for 20 minutes', async () => {
  const secret = newNonceKey(), b = new Browser('');
  b.keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const pub = b64url(await crypto.subtle.exportKey('raw', b.keys.publicKey));
  const now = Date.now(), [token, nonce, sig] = (await b.proof('k1', await makeNonce(secret, now))).split('.');
  const ok = (at, s = secret) => proven(s, pub, token, nonce, sig, at);
  assert.equal(await ok(now + 19 * 60000), true);
  assert.equal(await ok(now + 21 * 60000), false);
  assert.equal(await ok(now - 1), false);
  assert.equal(await ok(now, newNonceKey()), false);
});
test('devices are listed, and signed out one by one or all at once', async () => {
  const id = 'u040033', password = 'new-password-1';
  const laptop = new Browser(LAPTOP), phone = new Browser(PHONE);
  const list = async (b) => (await b.call('devices', { token: await b.proof() })).devices;
  await laptop.signIn(id, password);
  await laptop.signIn(id, password); /* a second tab is the same device */
  await phone.signIn(id, password);
  let seen = await list(laptop);
  assert.deepEqual(seen.map((x) => x.name).slice(0, 2), ['Edge on Windows', 'Chrome on Android phone']);
  assert.deepEqual(seen.map((x) => x.here), seen.map((_, i) => i === 0));
  assert.equal(seen.length, 3, 'and the plain session of an earlier test');
  assert.ok(!JSON.stringify(seen).includes(phone.token) && seen[1].started && seen[1].seen);
  const c = new Client(await phone.proof());
  await c.next('hello');
  seen = await list(laptop);
  assert.equal(seen[1].active, true);
  /* somebody else cannot sign it out */
  const other = new Browser(PHONE);
  await other.signIn(D, 'password-' + D);
  await other.call('devices', { token: await other.proof(), out: seen[1].id });
  assert.equal((await list(laptop)).length, 3);
  await laptop.call('devices', { token: await laptop.proof(), out: seen[1].id });
  assert.equal(await c.closed, 4001);
  assert.equal((await phone.call('data', { token: await phone.proof() })).status, 401);
  assert.equal((await list(laptop)).length, 2);
  assert.equal((await laptop.call('devices', { token: await laptop.proof(), all: true })).ok, true);
  assert.equal((await laptop.call('data', { token: await laptop.proof() })).status, 401);
  assert.equal((await data(id)).status, 401, 'the plain one too');
  assert.equal((await list(other)).filter((x) => x.here).length, 1, 'other people stay signed in');
  await other.call('logout', { token: other.token });
});
test('devices get plain names', () => {
  const names = [[PHONE, 'Chrome on Android phone'], [LAPTOP, 'Edge on Windows'], ['', 'Unknown device'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 'Safari on iPhone'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', 'iPhone'],
    ['Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 Telegram-Android/12.1', 'Telegram on Android phone'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox on Mac']];
  for (const [ua, name] of names) assert.equal(deviceName(ua), name);
});
test('taking someone off the list signs them out and closes their rooms', async () => {
  const load = (tables) => post('admin/load', { key: KEY, tables });
  await load({ accounts: TABLES.accounts.filter((x) => x.id !== 'u040033') });
  assert.equal((await data('u040033')).status, 401);
  assert.match((await post('login', { id: 'u040033', password: 'new-password-1' })).error, /do not match/);
  await load({ accounts: TABLES.accounts, conversation_members: TABLES.conversation_members.filter((m) => m.account_id !== T) });
  const c = new Client((await post('login', { id: T, password: 'password-' + T })).token);
  assert.ok(!(await c.next('hello')).convs.some((x) => x.id === 'g2301'));
  c.ws.close();
  await load({ conversation_members: TABLES.conversation_members });
});
test('a sign-in with no account is deleted, with what it wrote', async () => {
  const load = (tables) => post('admin/load', { key: KEY, tables });
  const left = (ids) => post('admin/leftovers', { key: KEY, ids });
  assert.match((await post('admin/leftovers', { key: 'wrong' })).error, /key/);
  assert.deepEqual((await left()).ids, []);
  const extra = ['u900001', 'u900002'].map((id) => ({ id, bmu_id: id, name: 'Test ' + id, initials: 'T', kind: 'student' }));
  await load({ accounts: [...TABLES.accounts, ...extra] });
  for (const x of extra) await joinAs(x.id);
  const c = new Client(tok.u900001);
  await c.next('hello');
  c.send({ t: 'send', conv: 'dm:u900001:u900002', cid: 'left-1', text: 'only theirs' });
  await c.next('ack');
  c.send({ t: 'send', conv: 'dm:' + A + ':u900001', cid: 'left-2', text: 'to a real person' });
  await c.next('ack');
  await post('profile', { token: tok.u900001, bio: 'mine' });
  await post('friend', { token: tok.u900001, id: A, on: true });
  await load({ accounts: TABLES.accounts });
  assert.equal(await c.closed, 4001);
  const seen = await data(A);
  assert.ok(!seen.cards.some((x) => x.id === 'u900001') && !seen.friendship.waiting.length);
  assert.deepEqual((await left()).ids, ['u900001', 'u900002']);
  assert.match((await left([A])).error, /Nothing was deleted/, 'never somebody with an account');
  assert.match((await left(['u900001', A])).error, /Nothing was deleted/);
  assert.deepEqual((await left(['u900001', 'u900002'])).deleted, ['u900001', 'u900002']);
  assert.deepEqual((await left()).ids, []);
  const again = new Client(tok[A]);
  const { convs } = await again.next('hello');
  assert.ok(convs.length && !JSON.stringify(convs).includes('to a real person'));
  again.ws.close();
  /* the same ID, added again, starts from nothing */
  await load({ accounts: [...TABLES.accounts, ...extra] });
  await joinAs('u900001');
  const fresh = new Client(tok.u900001);
  assert.ok(!JSON.stringify(await fresh.next('hello')).includes('theirs'));
  const clean = await data('u900001');
  assert.ok(!clean.cards.some((x) => x.id === 'u900001') && !clean.friendship.asked.length);
  await load({ accounts: TABLES.accounts });
  await left(['u900001']);
});
test('a large table survives being stored in parts', async () => {
  const lost_found = Array.from({ length: 9000 }, (_, i) => ({ id: 'l' + i, title: 'Зонт '.repeat(20) }));
  assert.equal((await post('admin/load', { key: KEY, tables: { lost_found } })).loaded.lost_found, 9000);
  assert.deepEqual((await data(A)).tables.lost_found, lost_found);
});
test('a notification is encrypted as the standard says', async () => {
  /* the worked example in RFC 8291, section 5 */
  const pub = unb64url('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  const pair = { publicKey: await crypto.subtle.importKey('raw', pub, EC, true, []), privateKey: await crypto.subtle.importKey('jwk', jwk, EC, false, ['deriveBits']) };
  const out = await encrypt('When I grow up, I want to be a watermelon',
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    { pair, salt: unb64url('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(b64url(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('only real push services are called', () => {
  const keys = { p256dh: b64url(new Uint8Array(65).fill(4)), auth: b64url(new Uint8Array(16)) };
  const ok = (endpoint, k = keys) => !!goodSubscription({ endpoint, keys: k });
  for (const u of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) assert.ok(ok(u), u);
  for (const u of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evilpush.apple.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', PUSH + '/x', '', null]) assert.ok(!ok(u), String(u));
  assert.ok(!ok('https://web.push.apple.com/x', { p256dh: 'AA', auth: 'AA' }));
});
test('campus dates', () => {
  assert.equal(campusDay(Date.parse('2026-12-28T18:59:00Z')), '2026-12-28');
  assert.equal(campusDay(Date.parse('2026-12-28T19:00:00Z')), '2026-12-29', 'midnight in Tashkent');
  assert.equal(new Date(campusHour(9, 1, Date.parse('2026-12-28T19:30:00Z'))).toISOString(), '2026-12-30T04:00:00.000Z');
  assert.deepEqual(datesOn('2027-02-28'), ['02-28', '02-29']); assert.deepEqual(datesOn('2028-02-28'), ['02-28']);
  assert.ok(goodDate('02-29') && goodDate('12-31')); for (const d of ['02-30', '13-01', '00-10', '2-3', '2001-02-03']) assert.ok(!goodDate(d), d);
  assert.equal(birthdayText(['Ann', 'Tom']), 'Ann and Tom have birthdays today. Send them a message!');
  assert.equal(birthdayText(['A', 'B', 'C', 'D', 'E']), 'A, B, C and 2 more have birthdays today. Send them a message!');
});
test('a birthday is announced only by the person who has it', async () => {
  const today = campusDay().slice(5), set = (id, more) => post('birthday', { token: tok[id], ...more });
  const names = async (id) => (await data(id)).birthdays.people.map((p) => p.name).sort();
  assert.equal((await post('birthday', { md: today })).status, 401);
  assert.deepEqual((await data(A)).birthday, { md: '03-15', announce: false }, 'the loaded date, not announced');
  assert.match((await set(A, { md: '02-31' })).error, /not a date/);
  assert.deepEqual((await set(T, { md: today })), { status: 200, md: today, announce: false });
  assert.deepEqual(await names(T), ['Tom'], 'they still get their own greeting');
  assert.deepEqual(await names(A), [], 'nobody else is told');
  const { birthdays, ...rest } = await data(D);
  assert.deepEqual(birthdays.people, []); assert.ok(!JSON.stringify(rest).includes(today), 'nor is the date in what they receive');
  await set(T, { md: today, announce: true });
  assert.deepEqual(await names(A), ['Tom']);
  a.send({ t: 'block', user: T, on: true }); await a.next('blocked');
  assert.deepEqual(await names(A), [], 'not across a block');
  a.send({ t: 'block', user: T, on: false }); await a.next('blocked');
  assert.deepEqual(await set(D, { md: '', announce: true }), { status: 200, md: '', announce: false });
});
const phone = async (path) => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const auth = crypto.getRandomValues(new Uint8Array(16)), pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, auth, pub, sub: { endpoint: PUSH + path, keys: { p256dh: b64url(pub), auth: b64url(auth) } } };
};
const read = async (p, body) => {
  const bits = async (salt, secret, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
    await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), n * 8));
  const salt = body.subarray(0, 16), theirs = body.subarray(21, 86);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, p.pair.privateKey, 256));
  const secret = await bits(p.auth, shared, Buffer.concat([Buffer.from('WebPush: info\0'), p.pub, theirs]), 32);
  const key = await crypto.subtle.importKey('raw', await bits(salt, secret, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const text = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await bits(salt, secret, Buffer.from('Content-Encoding: nonce\0'), 12) }, key, body.subarray(86)));
  assert.equal(text.at(-1), 2);
  return JSON.parse(text.subarray(0, -1));
};
test('a phone gets the birthday, encrypted and signed, and stops when told', async () => {
  const got = [], answer = {};
  const service = createServer((q, r) => {
    const parts = [];
    q.on('data', (x) => parts.push(x)).on('end', () => { got.push({ path: q.url, headers: q.headers, body: Buffer.concat(parts) }); r.writeHead(answer[q.url] || 201).end(); });
  }).listen(8801, '127.0.0.1');
  try {
    const mine = await phone('/ann'), toms = await phone('/tom'), old = await phone('/old');
    answer['/old'] = 410;
    assert.equal((await post('push', { sub: mine.sub })).status, 401);
    assert.match((await post('push', { token: tok[A], sub: { ...mine.sub, endpoint: 'https://evil.example/x' } })).error, /cannot get/);
    for (const [id, p] of [[A, old], [A, mine], [T, toms]]) assert.ok((await post('push', { token: tok[id], sub: p.sub })).key);
    const { key } = await post('push', { token: tok[A] });
    assert.equal(unb64url(key).length, 65); assert.ok(!JSON.stringify(await post('push', { token: tok[A] })).includes('"d"'), 'the private half stays');
    for (let i = 0; i < 40 && got.length < 3; i++) await new Promise((r) => setTimeout(r, 200));
    const to = (path) => got.filter((g) => g.path === path);
    assert.deepEqual([to('/ann').length, to('/tom').length, to('/old').length], [1, 1, 1], 'one each');
    const note = await read(mine, to('/ann')[0].body);
    assert.equal(note.body, "Today is Tom's birthday. Send them a message!");
    assert.match((await read(toms, to('/tom')[0].body)).title, /Happy birthday/);
    const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(to('/ann')[0].headers.authorization), [h, c, sig] = jwt.split('.');
    assert.equal(k, key); assert.equal(JSON.parse(Buffer.from(c, 'base64url')).aud, PUSH);
    assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' },
      await crypto.subtle.importKey('raw', unb64url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), unb64url(sig), Buffer.from(h + '.' + c)), 'signed by the server');
    /* a second device the same day must not make everybody hear it again */
    await post('push', { token: tok[A], sub: (await phone('/ann2')).sub });
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(to('/ann').length, 1);
    assert.ok(!(await post('push', { token: tok[A], off: mine.sub.endpoint })).error);
  } finally { service.close(); }
});
test('a phone hears about a message left unread, and only then', async () => {
  const got = [];
  const service = createServer((q, r) => {
    const parts = [];
    q.on('data', (x) => parts.push(x)).on('end', () => { got.push({ path: q.url, headers: q.headers, body: Buffer.concat(parts) }); r.writeHead(201).end(); });
  }).listen(8801, '127.0.0.1');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = async (id) => { const c = new Client(tok[id]); await c.next('hello'); return c; };
  const a = await open(A), t = await open(T);
  const dm = 'dm:' + [A, T].sort().join(':');
  let n = 0;
  const say = async (c, conv, text) => { c.send({ t: 'send', conv, cid: 'push' + (++n), text }); return (await c.next('ack')).msg; };
  const heard = async (p, count, ms = 4000) => {
    const mine = () => got.filter((g) => g.path === p.path);
    for (let i = 0; i < ms / 100 && mine().length < count; i++) await wait(100);
    assert.equal(mine().length, count, 'rings');
    return count ? read(p, mine()[count - 1].body) : null;
  };
  try {
    const mine = { ...(await phone('/m1')), path: '/m1' }, quiet = { ...(await phone('/m2')), path: '/m2' }, old = { ...(await phone('/m3')), path: '/m3' };
    assert.equal((await post('push', { token: tok[A], sub: mine.sub, chats: 2 })).chats, 2);
    assert.equal((await post('push', { token: tok[A], sub: mine.sub })).chats, 2, 'a later visit keeps the choice');
    assert.equal((await post('push', { token: tok[A], sub: quiet.sub, chats: 1 })).chats, 1);
    assert.equal((await post('push', { token: tok[A], sub: old.sub })).chats, 0, 'nobody gets messages without asking');
    const name = TABLES.accounts.find((x) => x.id === T).name;

    await say(t, dm, 'Are you there?');
    assert.deepEqual(await heard(mine, 1), { title: name, body: 'Are you there?', tag: 'chat-' + dm, conv: dm });
    assert.deepEqual(await heard(quiet, 1), { title: name, body: 'New message', tag: 'chat-' + dm, conv: dm });
    assert.equal(got.find((g) => g.path === '/m1').headers.urgency, 'high');
    /* more messages do not ring at once, and then once for all of them */
    await say(t, dm, 'Hello?'); const last = await say(t, dm, 'Anyone?');
    await wait(1200); await heard(mine, 1, 0);
    assert.deepEqual([(await heard(mine, 2)).title, (await read(quiet, got.filter((g) => g.path === '/m2')[1].body)).body], [name + ' (3)', '3 new messages']);

    /* read in time: silence */
    a.send({ t: 'read', conv: dm, seq: last.seq }); await wait(100);
    const now = await say(t, dm, 'Quick one'); a.send({ t: 'read', conv: dm, seq: now.seq });
    await wait(1500); await heard(mine, 2, 0);
    /* deleted in time: silence */
    t.send({ t: 'del', seq: (await say(t, dm, 'Oops')).seq });
    await wait(1500); await heard(mine, 2, 0);
    /* using the portal: silence; away from it: it rings */
    a.send({ t: 'look', on: true }); await wait(100); await say(t, dm, 'On screen');
    await wait(1500); await heard(mine, 2, 0);
    a.send({ t: 'look', on: false }); await wait(100); await say(t, dm, 'Gone');
    await heard(mine, 3);
    /* muted: silence, on every device of the same person */
    const a2 = await open(A);
    a.send({ t: 'read', conv: dm, seq: 1e9 }); a.send({ t: 'mute', conv: dm, on: true });
    assert.equal((await a2.next('muted')).on, true);
    await say(t, dm, 'Muted'); await wait(1500); await heard(mine, 3, 0);
    a.send({ t: 'mute', conv: dm, on: false }); await wait(100);
    /* the shared campus chat never rings */
    const room = TABLES.conversations.find((c) => c.audience === 'everyone').id;
    await say(t, room, 'Everybody!'); await wait(1500); await heard(mine, 3, 0);
    /* a group says who wrote */
    t.send({ t: 'group', title: 'Plans', members: [A] }); const g = (await t.next('made')).conv;
    await say(t, g, 'First'); const note = await heard(mine, 4);
    assert.deepEqual([note.title, note.body], ['Plans', name.split(' ')[0] + ': First']);
    await heard(old, 0, 0);
    a2.ws.close();
    for (const p of [mine, quiet, old]) await post('push', { token: tok[A], off: p.sub.endpoint });
  } finally { service.close(); a.ws.close(); t.ws.close(); }
});
test('a timetable is joined into one row per class', () => {
  const all = parseTimetable(EDUPAGE.tables);
  assert.deepEqual(groupNames(all), ['2AF3', '2LOG', '2PM7']);
  assert.deepEqual(classesOf(all, '2af3'), [{ day: 1, start: '13:00', end: '14:00', code: 'FIN201', name: 'Introduction to Finance',
    kind: 'Lecture', room: 'D201', teacher: 'Ann B', weeks: '', part: '' }]);
  const [python, finance] = classesOf(all, '2LOG');
  assert.deepEqual([python.start, python.end, python.kind, python.part, python.weeks], ['11:00', '13:00', 'Elective', 'PYTHON', 'Week 1 of 2']);
  assert.equal(finance.code, 'FIN201');
  assert.deepEqual(classesOf(all, ''), []);
  assert.throws(() => parseTimetable([]), /no classes/);
  assert.deepEqual([schoolYear('2026-12-28'), schoolYear('2027-07-31'), schoolYear('2027-08-01')], [2026, 2026, 2027]);
});
test('the class timetable comes from EduPage, once for everybody, to signed-in people only', async () => {
  assert.equal((await post('timetable', { group: '2AF3' })).status, 401);
  const asked = [];
  const edu = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c)).on('end', () => {
      asked.push([req.url.split('=')[1], ...JSON.parse(body).__args]);
      res.end(JSON.stringify({ r: req.url.includes('ttviewer') ? { regular: { default_num: '7' } } : { dbiAccessorRes: EDUPAGE } }));
    });
  });
  await new Promise((r) => edu.listen(8802, '127.0.0.1', r));
  const ask = (id, group) => post('timetable', { token: tok[id], group });
  const [one, two] = await Promise.all([ask(A, '2AF3'), ask(T, '2LOG')]);
  assert.deepEqual([one.classes.length, two.classes.length], [1, 2]);
  assert.deepEqual(one.groups, ['2AF3', '2LOG', '2PM7']);
  assert.deepEqual(asked, [['getTTViewerData', null, schoolYear(campusDay())], ['regularttGetData', null, '7']], 'two people, one reading');
  edu.closeAllConnections(); await new Promise((r) => edu.close(r));
  await new Promise((r) => setTimeout(r, 1100));
  const later = await ask(A, '2AF3');
  assert.deepEqual([later.at, later.classes.length], [one.at, 1], 'the last copy stays while EduPage is away');
});
test('a profile card is saved, and everyone signed in sees it', async () => {
  const save = (id, more) => post('profile', { token: tok[id], ...more });
  const cardFor = async (viewer, id) => (await data(viewer)).cards.find((c) => c.id === id);
  const jpeg = (n) => Buffer.from([255, 216, 255, n]).toString('base64');
  assert.equal((await post('profile', { bio: 'x' })).status, 401);
  assert.equal(await cardFor(T, A), undefined, 'nobody has a card until they save one');
  const { card } = await save(A, { headline: ' Finance ', bio: 'Hello <b>', photo: jpeg(1), cover: jpeg(2) });
  assert.deepEqual({ ...card, photo: 0, cover: 0 }, { id: A, headline: 'Finance', bio: 'Hello <b>', photo: 0, cover: 0 });
  assert.deepEqual(await cardFor(T, A), card);
  assert.deepEqual([...new Uint8Array(await (await download(tok[T], card.photo)).arrayBuffer())], [255, 216, 255, 1]);
  assert.equal((await download('nope', card.photo)).status, 401);
  assert.match((await save(A, { bio: 'x'.repeat(501) })).error, /too long/);
  for (const photo of ['<svg>', Buffer.from('<svg onload=1>').toString('base64'), Buffer.alloc(500 * 1024, 255).toString('base64'), { a: 1 }]) {
    assert.match((await save(A, { photo })).error, /cannot be used/);
  }
  assert.match((await save(A, { cover: 'linear-gradient(red);background:url(//evil)' })).error, /cannot be used/);
  const after = (await save(A, { cover: 'linear-gradient(135deg,#7C3AED,#C026D3)', photo: null })).card;
  assert.deepEqual(after, { id: A, headline: 'Finance', bio: 'Hello <b>', photo: null, cover: 'linear-gradient(135deg,#7C3AED,#C026D3)' }, 'the rest stays');
  assert.equal((await download(tok[A], card.photo)).status, 404, 'the old picture is deleted');
  assert.equal((await download(tok[A], card.cover)).status, 404);
});
test('friends: both agree, either can end it, and a block does', async () => {
  const friend = (id, other, on) => post('friend', { token: tok[id], id: other, on });
  const of = async (id) => (await data(id)).friendship;
  await post('admin/load', { key: KEY, tables: { profiles: TABLES.profiles } }); /* the blocks above ended it */
  const none = { friends: [], asked: [], waiting: [] };
  const birthdaySeen = async (viewer, id) => (await data(viewer)).tables.people.find((p) => p.id === id).birthday;
  assert.equal((await post('friend', { id: D, on: true })).status, 401);
  assert.match((await friend(A, A, true)).error, /no such person/);
  assert.match((await friend(A, 'z999999', true)).error, /no such person/);
  assert.match((await friend(A, 's010001', true)).error, /Only students/);
  assert.deepEqual(await of(D), none);
  await friend(A, D, true);
  assert.deepEqual((await friend(A, D, true)).asked, [D], 'asking twice is asking once');
  assert.deepEqual(await of(D), { ...none, waiting: [A] });
  assert.equal(await birthdaySeen(A, D), undefined, 'asking alone shows nothing');
  assert.equal(await birthdaySeen(D, A), undefined);
  assert.deepEqual(await friend(D, A, true), { status: 200, ...none, friends: [A] });
  assert.deepEqual((await of(A)).friends.sort(), [T, D].sort());
  assert.equal(await birthdaySeen(D, A), '03-15');
  assert.equal(await birthdaySeen(A, D), '', 'a date they took off stays off');
  assert.deepEqual((await friend(D, A, false)), { status: 200, ...none });
  assert.deepEqual((await of(A)).friends, [T]);
  await friend(D, A, true);
  assert.deepEqual((await friend(A, D, false)).waiting, [], 'declined');
  assert.deepEqual(await of(D), none);
  /* a live page hears about it, and a block ends it */
  const live = new Client((await post('login', { id: D, password: 'password-' + D })).token);
  await live.next('hello');
  await friend(A, D, true);
  assert.deepEqual((await live.next('friends')).waiting, [A]);
  await friend(D, A, true);
  live.send({ t: 'block', user: A, on: true });
  await live.next('blocked');
  assert.deepEqual(await of(D), none);
  assert.match((await friend(A, D, true)).error, /cannot add/);
  live.send({ t: 'block', user: A, on: false });
  await live.next('blocked');
  live.ws.close();
  /* a friendship that came with the loaded profiles can end too */
  assert.deepEqual((await friend(T, A, false)).friends, []);
  assert.deepEqual((await of(A)).friends, []);
  await post('admin/load', { key: KEY, tables: { profiles: TABLES.profiles } });
});
/* what people share */
/* tests write faster than a person may, so they wait when the server says so */
const share = async (id, body = {}) => {
  const r = await post('shared', { token: tok[id], ...body });
  if (!/too fast/.test(r.error)) return r;
  await new Promise((done) => setTimeout(done, 10100));
  return post('shared', { token: tok[id], ...body });
};
const send = async (id, kind, doc, more) => {
  const r = await share(id, { do: 'post', kind, doc, ...more });
  return r.error ? r : r.posts.find((p) => p.kind === kind && p.owner === id);
};
const sees = async (id, row) => (await share(id)).posts.some((p) => p.id === row.id);
test('shared: a request goes to its desk, is answered there, and nobody else reads it', async () => {
  const r = await send(A, 'lost_found', { type: 'Lost', title: 'Umbrella', location: 'Library', contact: '+998 1' });
  const at = async (id) => (await share(id)).posts.find((p) => p.id === r.id);
  assert.equal((await at(D)).doc.contact, undefined, 'the contact is for the desk');
  assert.equal((await at('s010001')).doc.contact, '+998 1');
  assert.match((await share(D, { do: 'answer', id: r.id, status: 'Resolved' })).error, /Only the people/);
  assert.match((await share('s010001', { do: 'answer', id: r.id, status: 'Stolen' })).error, /not a possible/);
  await share('s010001', { do: 'answer', id: r.id, status: 'Resolved' });
  assert.deepEqual([(await at(A)).status, (await at(A)).by], ['Resolved', 's010001']);
  assert.match((await share(D, { do: 'remove', id: r.id })).error, /cannot remove/);

  const book = await send(A, 'request', { what: 'book', item: 'lib-1', title: 'A book' }, { desk: 'su' });
  assert.ok(await sees(T, book), 'the desk'); assert.ok(!(await sees(D, book)), 'another student');
  assert.match((await share(A, { do: 'post', kind: 'request', desk: 'canteen', doc: { what: 'x', title: 'y' } })).error, /does not take/);
});
test('shared: answered things make room for new ones, open ones do not', async () => {
  const lost = (n) => send(D, 'lost_found', { type: 'Lost', title: 'Glove ' + n, location: 'Hall' });
  const first = await lost(0);
  for (let n = 1; n < 30; n++) assert.ok((await lost(n)).id);
  assert.match((await lost(30)).error, /too many/);
  await share('s010001', { do: 'answer', id: first.id, status: 'Resolved' });
  assert.equal((await lost(31)).doc.title, 'Glove 31');
  assert.ok(!(await sees(D, first)), 'the resolved one is gone');
  assert.match((await lost(32)).error, /too many/);
});
test('shared: one court, one time, one booking', async () => {
  const slot = { what: 'booking', item: 'hall|2027-01-02|10:00', title: 'Hall' };
  const mine = await send(A, 'request', slot, { desk: 'sports' });
  assert.match((await send(D, 'request', slot, { desk: 'sports' })).error, /just taken/);
  const d = await share(D);
  assert.ok(d.taken.includes(slot.item)); assert.ok(!JSON.stringify(d.posts).includes('2027-01-02'), 'not whose it is');
  await share(A, { do: 'remove', id: mine.id });
  assert.ok((await send(D, 'request', slot, { desk: 'sports' })).id);
});
test('shared: own things stay own, a place is for friends, anonymous is nameless', async () => {
  const cv = await send(A, 'cv', { text: 'my life' });
  for (const id of [T, D, 's010001']) assert.ok(!(await sees(id, cv)));
  await send(A, 'cv', { text: 'my new life' });
  assert.equal((await share(A)).posts.filter((p) => p.kind === 'cv').length, 1);
  await post('friend', { token: tok[A], id: T, on: true }); await post('friend', { token: tok[T], id: A, on: true });
  const place = await send(A, 'place', { place: 'Library' });
  assert.ok(await sees(T, place)); assert.ok(!(await sees(D, place)));
  await share(A, { do: 'post', kind: 'feedback', anonymous: true, doc: { text: 'colder water' } });
  const f = (await share(T)).posts.find((p) => p.kind === 'feedback');
  assert.equal(f.owner, null); assert.ok(!JSON.stringify(f).includes(A));
  assert.ok(!(await share(D)).posts.some((p) => p.kind === 'feedback'));
});
test('shared: votes count once, a ballot holds one film, a quiz keeps the best', async () => {
  const mark = (id, kind, item, value) => share(id, { do: 'mark', kind, item, value });
  const t1 = await send(A, 'track', { title: 'Song', artist: 'Band' });
  await mark(A, 'vote', t1.id, 1); await mark(A, 'vote', t1.id, 1);
  assert.equal((await mark(D, 'vote', t1.id, 1)).counts.vote[t1.id], 2);
  assert.equal((await mark(D, 'vote', t1.id, 0)).counts.vote[t1.id], 1);
  await mark(A, 'film', 'one', 1);
  assert.deepEqual((await mark(A, 'film', 'two', 1)).counts.film, { two: 1 });
  await mark(A, 'quiz', 'q', 50);
  assert.deepEqual((await mark(A, 'quiz', 'q', 20)).scores, [{ account_id: A, points: 50 }]);
  assert.ok((await mark(A, 'quiz', 'q', 5000)).error); assert.ok((await mark(A, 'toString', 'q', 1)).error);
  assert.ok((await mark('s010001', 'vote', t1.id, 1)).error, 'staff do not vote');
});
test('shared: a photo waits for approval, and only a jpeg is taken', async () => {
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]).toString('base64');
  assert.match((await send(A, 'media', { caption: 'x' }, { picture: Buffer.from('<svg>').toString('base64') })).error, /cannot be used/);
  assert.match((await send(A, 'media', { caption: 'x' })).error, /Choose a photo/);
  const m = await send(A, 'media', { caption: 'Winter' }, { picture: photo });
  const get = async (id) => (await fetch(BASE + '/api/file/' + m.id, { headers: { Origin: ORIGIN, Authorization: 'Bearer ' + tok[id] } })).status;
  assert.equal(await get(A), 200); assert.equal(await get(D), 404); assert.ok(!(await sees(D, m)));
});
test('shared: a private room opens with its code only', async () => {
  const r = await send(A, 'room', { name: 'Finals' });
  assert.ok(!(await sees(D, r)));
  assert.match((await share(D, { do: 'mark', kind: 'room', item: r.id, value: 0 })).error, /private/);
  assert.match((await share(D, { do: 'enterRoom', code: 'zzzzzz' })).error, /No open room/);
  await share(D, { do: 'enterRoom', code: r.id.slice(0, 6).toUpperCase() });
  await share(D, { do: 'mark', kind: 'room', item: r.id, value: 300 });
  assert.deepEqual((await share(A)).rooms[r.id][0], { user: D, points: 300 });
  await share(D, { do: 'leaveRoom', id: r.id }); assert.ok(!(await sees(D, r)));
  await share(D, { do: 'enterRoom', code: r.id.slice(0, 6) });
  const c = new Client(tok[D]); await c.next('hello');
  await share(A, { do: 'remove', id: r.id }); await c.next('shared', (m) => m.kind === 'room');
  c.ws.close();
});
test('shared: consoles change only their own settings, at the right level', async () => {
  const set = (id, org, key, value) => share(id, { do: 'set', org, key, value });
  assert.equal((await set('s060001', 'canteen', 'live_week', 'menu-a')).settings.canteen.live_week, 'menu-a');
  await set('s060001', 'canteen', 'stock:rice', 7);
  const seen = (await share(A)).settings.canteen;
  assert.deepEqual(seen, { live_week: 'menu-a' }, 'the stock is not for students');
  for (const [id, org, key] of [[A, 'canteen', 'live_week'], ['s060001', 'clubs', 'club:x'], ['s070002', 'clubs', 'club:x'], ['s060001', 'canteen', 'other']]) assert.ok((await set(id, org, key, 1)).error, id + key);
  assert.equal((await set('s070001', 'clubs', 'club:chess', { hidden: true })).settings.clubs['club:chess'].hidden, true);
  assert.match((await share(D, { do: 'post', kind: 'club_post', desk: 'chess', doc: { text: 'x' } })).error, /Only a leader/);
});
test('shared: a change is announced to those who may see it', async () => {
  const c = new Client(tok[D]); await c.next('hello');
  await send(A, 'event', { title: 'Private', date: '2027-01-01' }); await c.quiet('shared');
  await send(A, 'listing', { title: 'Lamp', price: '10' }); await c.next('shared', (m) => m.kind === 'listing');
  c.ws.close();
});

/* what an office keeps on its student page */
const keep = (id, org, list, ...rows) => share(id, { do: 'saveRows', org, list, rows });
const PARTY = { title: 'Party', date: '2027-03-01', time: '18:00', place: 'Hall', price_value: 0, capacity: 3 };
test('lists: the forms in the consoles ask for the fields the server knows', () => {
  const src = (f) => readFileSync(new URL('../../assets/js/' + f, import.meta.url), 'utf8');
  const shared = src('shared.js'), lay = shared.slice(shared.indexOf('const EV_COLOR'), shared.indexOf('function hasExamples'));
  const { LIST_FORMS, LIST_OFFICE, LIST_ROW } = new Function('document', lay + src('lists.js') + ';return {LIST_FORMS,LIST_OFFICE,LIST_ROW}')({});
  assert.deepEqual(Object.keys(LIST_FORMS).sort(), Object.keys(LISTS).sort());
  assert.deepEqual(Object.keys(LIST_ROW).sort(), Object.keys(LISTS).sort());
  for (const [name, list] of Object.entries(LISTS)) {
    const form = LIST_FORMS[name];
    assert.deepEqual(form.fields.map((f) => f[0]).sort(), Object.keys(list.fields).sort(), name);
    for (const [f, label, kind] of form.fields) {
      if (kind !== 'fixed') assert.equal(/\*$/.test(label), !!list.fields[f].need, name + '.' + f + ' required');
      if (list.fields[f].of) assert.deepEqual(kind.map((k) => k[0]), list.fields[f].of, name + '.' + f);
    }
    if (list.org !== '*') assert.deepEqual(Object.keys(LIST_OFFICE).filter((o) => LIST_OFFICE[o].includes(name)).sort(), [].concat(list.org).sort(), name);
  }
});
test('lists: a row is checked field by field', () => {
  const bad = (list, doc) => cleanRow(LISTS[list], doc).error;
  assert.equal(bad('su_tickets', PARTY), undefined);
  assert.match(bad('su_tickets', { ...PARTY, title: ' ' }), /still empty/);
  assert.match(bad('su_tickets', { ...PARTY, date: '2027-02-30' }), /does not exist/);
  assert.match(bad('su_tickets', { ...PARTY, price_value: 1.5 }), /whole number/);
  assert.match(bad('su_tickets', { ...PARTY, title: {} }), /right form/);
  assert.match(bad('canteen_weeks', { starts_on: '2027-01-05' }), /Monday/); assert.equal(bad('canteen_weeks', { starts_on: '2027-01-04' }), undefined);
  assert.match(bad('sport_classes', { title: 'Yoga', day: 'mon', time: '10:00', until: '09:00' }), /end after/);
  const job = { title: 'x', company: 'y', job_type: 'remote', deadline: '2027-03-01' };
  for (const link_url of ['javascript:alert(1)', 'http://a.uz', 'https://a.uz/"onclick=']) assert.match(bad('jobs', { ...job, link_url }), /https/);
  assert.match(bad('jobs', { ...job, job_type: 'other' }), /options/);
  assert.match(bad('quiz_questions', { quiz_id: 'q', question: '?', a: '1', b: '2', correct: 'd' }), /left empty/);
  assert.deepEqual(cleanRow(LISTS.su_tickets, { ...PARTY, extra: 1 }).row, PARTY);
});
test('lists: only the office\'s lead changes them, and everyone sees the result', async () => {
  assert.match((await keep(A, 'su', 'su_tickets', { doc: PARTY })).error, /access level/);
  assert.match((await keep('s060001', 'canteen', 'su_tickets', { doc: PARTY })).error, /not kept here/);
  assert.match((await keep('s060001', 'su', 'su_tickets', { doc: PARTY })).error, /access level/);
  assert.match((await keep(A, 'student', 'calendar_events', { doc: {} })).error, /not kept here/);
  assert.match((await keep(T, 'su', 'toString', { doc: PARTY })).error, /not kept here/);
  const r = await keep(T, 'su', 'su_tickets', { doc: PARTY });
  const id = r.made[0], d = await share(D);
  assert.match(id, /^own-/); assert.equal(d.lists.su_tickets[0].doc.title, 'Party');
  assert.equal((await share(D, { known: d.listsAt })).lists, undefined, 'not sent again while it is the same');
  await keep(T, 'su', 'su_tickets', { id, doc: { ...PARTY, title: 'Ball' } }, { id: 'tk-1' });
  const now = (await share(D, { known: d.listsAt })).lists.su_tickets;
  assert.deepEqual(now.map((x) => [x.id, x.doc?.title]), [[id, 'Ball'], ['tk-1', undefined]], 'a row of the portal is remembered as gone');
  /* all or nothing */
  assert.ok((await keep(T, 'su', 'su_tickets', { doc: PARTY }, { doc: {} })).error);
  assert.equal((await share(D)).lists.su_tickets.length, 2);
  assert.match((await keep(T, 'su', 'su_tickets', { id: 'own-gone', doc: PARTY })).error, /no longer here/);
  /* events: each office its own, and the portal's are the union's */
  const ev = { title: 'Open day', date: '2027-03-02', category: 'social' };
  const e = (await keep('s040001', 'career', 'calendar_events', { doc: ev })).made[0];
  assert.match((await keep(T, 'su', 'calendar_events', { id: e })).error, /Another office/);
  assert.match((await keep('s040001', 'career', 'calendar_events', { id: 'ev-1' })).error, /Another office/);
  /* the store room is not for students */
  await keep('s060001', 'canteen', 'catering_stock', { doc: { item: 'Rice', unit: 'kg', qty: 5, par: 2 } });
  assert.equal((await share(A)).lists.catering_stock, undefined); assert.equal((await share('s060001')).lists.catering_stock.length, 1);
});
test('lists: a week goes with its meals', async () => {
  const week = (await keep('s060001', 'canteen', 'canteen_weeks', { doc: { starts_on: '2027-01-04' } })).made[0];
  await keep('s060001', 'canteen', 'canteen_menu', { doc: { week_id: week, day: 'mon', service: 'dinner', serves_from: '18:30', serves_to: '20:30', mains: 'Plov | Плов' } });
  assert.equal((await share(A)).lists.canteen_menu.length, 1);
  const after = (await keep('s060001', 'canteen', 'canteen_weeks', { id: week })).lists;
  assert.equal(after.canteen_menu, undefined); assert.equal(after.canteen_weeks, undefined);
});
test('tickets and seats stop when they run out', async () => {
  const id = (await share(D)).lists.su_tickets.find((x) => x.doc).id;
  const ask = (who, n) => send(who, 'request', { what: 'ticket', item: id, title: n + ' × Ball' }, { desk: 'su' });
  const first = await ask(A, 2);
  assert.equal((await share(D)).sold[id], 2);
  assert.match((await ask(D, 2)).error, /Only 1 left/);
  await share(T, { do: 'answer', id: first.id, status: 'Declined' });
  const second = await ask(D, 3);
  assert.match((await ask(A, 1)).error, /no tickets left/);
  assert.match((await share(T, { do: 'answer', id: first.id, status: 'Confirmed' })).error, /no tickets left/, 'given back, and gone');
  await share(D, { do: 'remove', id: second.id });
  const s = (await keep(T, 'su', 'revision_sessions', { doc: { title: 'WACC', date: '2027-03-01', time: '10:00', until: '11:00', location: 'B2', capacity: 1 } })).made[0];
  const seat = (who, value) => share(who, { do: 'mark', kind: 'seat', item: s, value });
  await seat(A, 1);
  assert.match((await seat(D, 1)).error, /full/);
  assert.deepEqual((await share(T)).seats[s], [A]); assert.deepEqual((await share(D)).seats, {});
  await seat(A, 0); assert.equal((await seat(D, 1)).counts.seat[s], 1);
});
test('answers: a note for the writer alone, a change, and no silent overwriting', async () => {
  const r = await send(A, 'request', { what: 'plan', title: 'Monthly' }, { desk: 'su' });
  const at = async (id) => (await share(id)).posts.find((p) => p.id === r.id);
  const answer = (status, more) => share(T, { do: 'answer', id: r.id, status, ...more });
  await answer('Declined', { was: '', note: 'Closed in May' });
  assert.equal((await at(A)).note, 'Closed in May');
  assert.match((await share('s010002', { do: 'answer', id: r.id, status: 'Confirmed', was: '' })).error, /Somebody else/);
  await answer('', { was: 'Declined' });
  assert.deepEqual([(await at(A)).status, (await at(A)).by, (await at(A)).note], [null, null, undefined]);
  await answer('Confirmed');
  await share(A, { do: 'remove', id: r.id });
  assert.equal((await at(T)).status, 'Cancelled', 'the office hears about it');
  assert.match((await answer('Confirmed')).error, /cancelled/);
  await share(T, { do: 'remove', id: r.id }); assert.equal(await at(A), undefined);
  const lost = await send(A, 'lost_found', { type: 'Lost', title: 'Hat', location: 'Hall' });
  await share('s010001', { do: 'answer', id: lost.id, status: 'Resolved', note: 'ask for Ann, +998' });
  assert.equal((await share(D)).posts.find((p) => p.id === lost.id).note, undefined, 'everyone sees the item, not the note');
});
test('a club\'s lead edits that club\'s page, and only the clubs office hides it', async () => {
  const set = (id, key, value) => share(id, { do: 'set', org: 'clubs', key, value });
  await post('admin/load', { key: KEY, tables: { org_members: [...TABLES.org_members, { id: '90', account_id: D, org_id: 'chess', level: 3, name: 'Dan', position: 'x' }, { id: '91', account_id: A, org_id: 'chess', level: 2, name: 'Ann', position: 'x' }] } });
  await set('s070001', 'club:chess', { hidden: true });
  const page = (await set(D, 'club:chess', { schedule: 'Mondays', hidden: false, gradient: 'x' })).settings.clubs['club:chess'];
  assert.deepEqual(page, { schedule: 'Mondays', hidden: true });
  assert.ok((await set(D, 'club:eco', { schedule: 'x' })).error); assert.ok((await set(A, 'club:chess', { schedule: 'x' })).error);
  assert.match((await set(D, 'club:chess', { schedule: 'x'.repeat(200) })).error, /too long/);
  assert.equal((await set('s070001', 'club:chess', { hidden: false })).settings.clubs['club:chess'].hidden, undefined);
  await post('admin/load', { key: KEY, tables: { org_members: TABLES.org_members } });
});

/* who may see, do and give what */
const give = (by, org, id, level, position = 'Helper') => share(by, { do: 'role', org, id, level, position });
const owner = (path, body) => post('admin/' + path, { key: KEY, ...body });
test('roles: the server knows every organisation the portal has', () => {
  const read = (f) => JSON.parse(readFileSync(new URL('../../data/' + f + '.json', import.meta.url), 'utf8'));
  for (const o of read('orgs').filter((x) => x.id !== 'student')) assert.ok((o.kind === 'club' ? CLUBS : OFFICES).includes(o.id), o.id);
  assert.deepEqual(read('clubs').map((c) => c.id).sort(), [...CLUBS].sort());
  assert.ok(!isOrg('student') && !isOrg('admin'));
});
test('roles: a people file with a wrong position is refused whole', () => {
  const row = { account_id: A, org_id: 'media', level: 3 }, problem = (...org_members) => cleanUpload({ org_members }, () => true).error;
  assert.equal(problem(row, { ...row, org_id: 'student', level: 1 }), undefined);
  for (const bad of [{ level: 4 }, { level: '3' }, { level: 0 }, { level: 1 }, { level: undefined }, { org_id: 'everything' }]) assert.ok(problem({ ...row, ...bad }), JSON.stringify(bad));
  assert.match(problem(row, { ...row, level: 2 }), /two rows/);
  assert.match(cleanUpload({ accounts: [{ id: A, kind: 'admin' }] }, () => true).error, /student or staff/);
});
test('roles: every level against every console action', async () => {
  /* A is given each level at the podcast club in turn; D sent it something */
  const track = await send(D, 'track', { title: 'T', artist: 'B' });
  const hall = await send(D, 'request', { what: 'community', title: 'Join us' }, { desk: 'volunteers' });
  const can = {};
  for (const level of [0, 2, 3]) {
    for (const org of ['podcast', 'volunteers']) if (level) assert.equal((await owner('role', { org, id: A, level, position: 'x' })).error, undefined);
    const ok = async (change) => !(await share(A, change)).error;
    can[level] = [
      (await share(A)).team.some((m) => m.org_id === 'podcast'),
      await sees(A, hall), await ok({ do: 'answer', id: track.id, status: 'Played' }),
      !(await post('desk', { token: tok[A], org: 'podcast' })).error,
      await ok({ do: 'post', kind: 'club_post', desk: 'podcast', doc: { text: 'x' } }),
      await ok({ do: 'role', org: 'podcast', id: T, level: 2, position: 'x' }),
      await ok({ do: 'saveRows', org: 'podcast', list: 'calendar_events', rows: [{ doc: { title: 'x', date: '2027-03-01', category: 'social' } }] }),
      await ok({ do: 'set', org: 'clubs', key: 'club:podcast', value: { schedule: 'x' } }),
    ].map(Number).join('');
  }
  assert.deepEqual(can, { 0: '00000000', 2: '11110000', 3: '11111111' });
  for (const [id, org] of [[A, 'podcast'], [A, 'volunteers'], [T, 'podcast']]) await owner('role', { org, id, level: 0 });
  assert.ok(!(await sees(A, hall)), 'and nothing after it is taken away');
});
test('roles: the clubs coordinator looks into every club, and only there', async () => {
  const club = await send(D, 'request', { what: 'community', title: 'Look' }, { desk: 'volunteers' });
  await owner('role', { org: 'volunteers', id: A, level: 2, position: 'Helper' });
  const office = await share('s070001');
  assert.ok(office.team.some((m) => m.org_id === 'volunteers' && m.account_id === A), 'the roster');
  assert.ok(!office.team.some((m) => m.org_id === 'su' || m.org_id === 'student'), 'not of an office');
  assert.ok(!(await sees('s070001', club)), 'not what students sent');
  for (const change of [{ do: 'answer', id: club.id, status: 'Confirmed' }, { do: 'remove', id: club.id }, { do: 'post', kind: 'club_post', desk: 'volunteers', doc: { text: 'x' } }]) assert.ok((await share('s070001', change)).error, change.do);
  assert.ok((await post('desk', { token: tok['s070001'], org: 'volunteers' })).error);
  await owner('role', { org: 'clubs', id: D, level: 2, position: 'Assistant' });
  assert.ok(!(await share(D)).team.some((m) => m.org_id === 'volunteers'), 'a moderator of the clubs office does not');
  for (const [id, org] of [[A, 'volunteers'], [D, 'clubs']]) await owner('role', { org, id, level: 0 });
  await share(D, { do: 'remove', id: club.id });
});
test('roles: nobody gives more than they may', async () => {
  const no = async (r, why) => assert.match((await r).error || 'allowed', why);
  await no(give(A, 'media', D, 2), /Only a leader/);
  await no(give(A, 'media', A, 3), /Only a leader/);
  await no(give('s010002', 'helpdesk', D, 2), /Only a leader/);
  await no(give('s010001', 'career', D, 2), /Only a leader/);
  await no(give('s010001', 'helpdesk', 's010001', 2), /your own/);
  await no(give('s010001', 'helpdesk', D, 3), /Only the owner/);
  await no(give('s070001', 'helpdesk', D, 2), /Only a leader/);
  await no(give('s070001', 'clubs', D, 3), /Only the owner/);
  for (const level of [1, 4, -1, 1.5, 'x', null, undefined]) await no(give('s010001', 'helpdesk', D, level), /access level/);
  for (const org of ['student', 'toString', '', 'nowhere']) await no(give('s070001', org, D, 2), /no such org/);
  await no(give('s010001', 'helpdesk', 'u999999', 2), /Nobody with that ID/);
  await no(give('s010001', 'helpdesk', D, 2, ' '), /what this person does/);
  await no(give('s010001', 'helpdesk', D, 2, 'x'.repeat(61)), /up to 60/);
  await no(give('s010001', 'helpdesk', D, 0), /no position here/);
  assert.match((await post('admin/role', { key: 'nope', org: 'media', id: D, level: 3, position: 'x' })).error, /not right/);
  assert.match((await post('admin/roles', { key: 'nope' })).error, /not right/);
});
test('roles: the clubs office appoints a lead, the lead builds a team, and it shows at once', async () => {
  const live = new Client(tok[D]); await live.next('hello');
  const office = await give('s070001', 'chess', D, 3, 'Club Leader');
  assert.equal(office.gives.chess, 3);
  assert.deepEqual(office.leads.filter((m) => m.org_id === 'chess').map((m) => m.account_id), [D]);
  await live.next('shared', (m) => m.kind === 'role');
  assert.deepEqual((await share(D)).gives, { chess: 2 });
  assert.equal((await share(A)).leads.length, 0, 'the list of leads is for the office');
  assert.ok((await data(A)).tables.club_team.some((t) => t.club_id === 'chess' && t.name === 'Dan' && !t.account_id), 'the club page names the lead');
  assert.equal((await give(D, 'chess', A, 2, 'Deputy')).error, undefined);
  assert.match((await give(D, 'chess', A, 3)).error, /Only the clubs coordinator/);
  assert.match((await give(A, 'chess', D, 0)).error, /Only a leader/);
  await give('s070001', 'chess', A, 3, 'Co-leader');
  assert.match((await give(D, 'chess', A, 0)).error, /Only the clubs coordinator/, 'one lead cannot remove the other');
  /* the people file does not undo it */
  await owner('load', { tables: { org_members: TABLES.org_members } });
  assert.deepEqual((await share(D)).gives, { chess: 2 });
  const { people, log } = await owner('roles', {});
  assert.ok(people.some((p) => p.org === 'chess' && p.id === D && p.level === 3));
  assert.ok(log.some((l) => l.org === 'chess' && l.by === 'Clubs' && l.level === 3));
  await owner('role', { org: 'chess', id: 'u040033', level: 2, position: 'x' });
  for (const accounts of [TABLES.accounts.filter((x) => x.id !== 'u040033'), TABLES.accounts]) await owner('load', { tables: { accounts } });
  assert.ok(!(await owner('roles', {})).people.some((p) => p.id === 'u040033'), 'no old access for somebody who left and came back');
  for (const id of [A, D]) await owner('role', { org: 'chess', id, level: 0 });
  assert.deepEqual((await share(D)).gives, {});
  live.ws.close();
});
test('roles: student chats open and close with the position, on the open page too', async () => {
  const live = new Client(tok[T]); await live.next('hello');
  const HD = 'support:helpdesk:' + A;
  await give('s010001', 'helpdesk', T, 2);
  assert.equal((await live.next('conv')).conv.id, HD);
  await give('s010001', 'helpdesk', T, 0);
  assert.equal((await live.next('gone')).conv, HD);
  live.send({ t: 'history', conv: HD });
  assert.match((await live.next('error')).error, /not in this chat/);
  /* the same when a new people file leaves somebody out */
  const colleague = new Client(tok['s010002']); await colleague.next('hello');
  await owner('load', { tables: { org_members: TABLES.org_members.filter((m) => m.account_id !== 's010002') } });
  assert.equal((await colleague.next('gone')).conv, HD);
  await owner('load', { tables: { org_members: TABLES.org_members } });
  live.ws.close(); colleague.ws.close();
});
test('a chat or a group needs people who have an account', async () => {
  const x = new Client(tok[A]); await x.next('hello');
  x.send({ t: 'send', conv: 'dm:' + A + ':u999999', cid: 'nobody', text: 'hi' });
  assert.match((await x.next('error')).error, /no such person/);
  x.send({ t: 'group', title: 'G', members: ['u999999'] });
  assert.match((await x.next('error')).error, /cannot be added/);
  x.ws.close();
});
test('flooding is refused', async () => {
  for (let i = 0; i < 70; i++) d.send({ t: 'react', seq: 1, emoji: 'x' });
  assert.match((await d.next('error')).error, /too fast/);
});
test('reset signs the student out and changes the code', async () => {
  const before = (await post('admin/code', { key: KEY, id: D })).code;
  const after = (await post('admin/reset', { key: KEY, id: D })).code;
  assert.notEqual(before, after);
  assert.equal(await d.closed, 4001);
  assert.match((await post('join', { id: D, code: before, password: 'password-9' })).error, /join code/);
});
test('signing out ends the session', async () => {
  await post('logout', { token: tok[T] });
  assert.equal(await t.closed, 4001);
  assert.equal(await new Client(tok[T]).closed, 4001);
});
test('a new ID is sent to its join code, and only so often', async () => {
  const hint = async (body) => (await post('login', body)).join;
  assert.equal(await hint({ id: D, password: '' , door: 'student' }), true, 'waiting to join');
  assert.equal(await hint({ id: D, password: 'x', door: 'staff' }), undefined, 'the other door');
  assert.equal(await hint({ id: A, password: 'wrong' }), undefined, 'has joined');
  assert.equal(await hint({ id: 'z999999', password: 'x' }), undefined, 'no such person');
  for (let i = 0; i < 40; i++) await post('login', { id: 'z' + (100000 + i), password: 'x' });
  const late = await post('login', { id: D, password: 'x' });
  assert.equal(late.join, undefined, 'a stranger trying many IDs stops being told');
  assert.match(late.error, /do not match/, 'and nobody is locked out');
});
test('password guessing is slowed down', async () => {
  let last;
  for (let i = 0; i < 9; i++) last = await post('login', { id: T, password: 'guess' + i });
  assert.match(last.error, /Too many/);
});

let failed = 0;
try {
  const end = Date.now() + 60000;
  while (!(await fetch(BASE).then((r) => r.ok, () => false))) {
    if (Date.now() > end) throw new Error('server did not start:\n' + log);
    await new Promise((r) => setTimeout(r, 300));
  }
  for (const [name, fn] of tests) {
    try { await fn(); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); }
  }
} finally {
  try { process.kill(-server.pid); } catch { /* already gone */ }
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
process.exit(failed ? 1 : 0);
