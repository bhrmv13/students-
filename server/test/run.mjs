/* Starts the server locally with an empty database and talks to it the way the portal does. */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { DESKS, ROOMS } from '../src/rooms.js';

const PORT = 8799, BASE = 'http://127.0.0.1:' + PORT, ORIGIN = 'https://bhrmv13.github.io';
const KEY = 'test-admin-key-not-a-real-one';
const dir = mkdtempSync(join(tmpdir(), 'bmu-'));
const server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--persist-to', dir, '--var', 'ADMIN_KEY:' + KEY],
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

test('shared rooms match the portal data', () => {
  const read = (n) => JSON.parse(readFileSync(new URL('../../data/' + n + '.json', import.meta.url)));
  const members = read('conversation_members');
  const expected = Object.fromEntries(read('conversations').filter((c) => c.category !== 'personal' && c.audience !== 'support')
    .map((c) => [c.id, { members: c.audience === 'everyone' ? null : members.filter((m) => m.conversation_id === c.id).map((m) => m.account_id).sort() }]));
  const actual = Object.fromEntries(Object.entries(ROOMS).map(([k, r]) => [k, { members: r.members && [...r.members].sort() }]));
  assert.deepEqual(actual, expected);
  const staff = read('org_members');
  assert.deepEqual(DESKS, Object.fromEntries(read('conversations').filter((c) => c.audience === 'support')
    .map((c) => [c.id, { staff: staff.filter((m) => m.org_id === c.desk_org && m.level >= 2).map((m) => m.account_id) }])));
});
test('only the portal may call it', async () => {
  assert.equal((await post('login', { id: A, password: 'x' }, 'https://evil.example')).status, 403);
});
test('admin key is required for join codes', async () => {
  assert.match((await post('admin/code', { key: 'nope', id: A })).error, /not right/);
});
test('joining needs the code made for that ID', async () => {
  const code = (await post('admin/code', { key: KEY, id: A })).code;
  assert.match((await post('join', { id: T, code, password: 'password-1' })).error, /join code/);
  for (const id of [A, T, D]) {
    const c = (await post('admin/code', { key: KEY, id })).code;
    tok[id] = (await post('join', { id, code: c.toLowerCase(), password: 'password-' + id })).token;
    assert.ok(tok[id]);
    assert.match((await post('join', { id, code: c, password: 'another-one' })).error, /already joined/);
  }
});
test('sign in checks the password', async () => {
  assert.match((await post('login', { id: A, password: 'wrong' })).error, /not right/);
  assert.ok((await post('login', { id: A, password: 'password-' + A })).token);
  assert.equal((await post('login', { id: 'u040033', password: 'x' })).join, true);
});
test('a bad token is refused', async () => {
  assert.equal(await new Client('nope').closed, 4001);
});
test('messages arrive live, once, with read receipts', async () => {
  a = new Client(tok[A]); t = new Client(tok[T]); d = new Client(tok[D]);
  const h = await a.next('hello'); await t.next('hello'); await d.next('hello');
  assert.deepEqual(h.convs.map((c) => c.id).sort(), Object.keys(ROOMS).sort());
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
});
test('a desk answers its own students only', async () => {
  const staff = async (id) => {
    const c = (await post('admin/code', { key: KEY, id })).code;
    const s = new Client((await post('join', { id, code: c, password: 'password-' + id })).token);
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
  for (let i = 0; i < 55; i++) (i % 2 ? d : t).send({ t: 'send', conv: 'mktchat', cid: 'p' + i, text: 'item ' + i });
  await d.next('ack', (m) => m.cid === 'p53'); await t.next('ack', (m) => m.cid === 'p54');
  a.send({ t: 'history', conv: 'mktchat' });
  const p1 = await a.next('history');
  assert.equal(p1.msgs.length, 50); assert.equal(p1.more, true);
  a.send({ t: 'history', conv: 'mktchat', before: p1.msgs[0].seq });
  const p2 = await a.next('history');
  assert.equal(p2.msgs.length, 5); assert.equal(p2.more, false);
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
