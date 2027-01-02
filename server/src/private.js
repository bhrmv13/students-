import { badRoster, CLUBS, holds, rosterFor } from './roles.js';

/* What the portal keeps on this server and not in data/, and who may read each row.
   The portal's page is only a view: whatever is not returned here never reaches the browser. */

/* rows chosen for each person by visibleTo() */
const PERSONAL = ['accounts', 'people', 'profiles', 'org_members', 'conversations', 'conversation_members',
  'messages', 'notifications', 'library_loans', 'su_team'];
/* the same for everyone, but only after signing in: these name real people */
const CAMPUS = ['profile_posts', 'quiz_leaderboard', 'lost_found', 'marketplace_items', 'radio_chat',
  'club_team', 'club_posts', 'revision_requests', 'track_requests', 'media_items'];
export const PRIVATE_TABLES = [...PERSONAL, ...CAMPUS];
/* The pictures themselves. They are never part of the private data a page loads:
   media_items names a file, and the page asks for it by id. */
const FILE_TABLES = ['media_files'];

const pick = (row, keys) => Object.fromEntries(keys.filter((k) => row[k] !== undefined).map((k) => [k, row[k]]));
/* the campus directory: how people find each other */
const ACCOUNT_CARD = ['id', 'bmu_id', 'name', 'initials', 'kind'];
const PERSON_CARD = ['id', 'name', 'email', 'initials', 'avatar_gradient', 'chat_key', 'role', 'group_code'];

/* The Students' Union holds elected posts, so every signed-in person sees who holds them.
   Built from org_members, so there is no second list to keep up to date. The union's own
   staff account is not a member of the team. */
const unionTeam = (table) => table('org_members').filter((m) => m.org_id === 'su').flatMap((m) => {
  const a = table('accounts').find((x) => x.id === m.account_id && x.kind === 'student');
  const p = table('people').find((x) => x.id === m.account_id) || {};
  return a ? [{ id: a.id, name: a.name, role: m.position, initials: a.initials, gradient: p.avatar_gradient }] : [];
});

/* Who runs each club, for the club's page: its leaders, and anybody in the loaded table who has no account here. */
const clubTeam = (table) => {
  const names = new Set(table('accounts').map((a) => a.name));
  return table('club_team').filter((t) => !names.has(t.name)).concat(table('org_members').filter((m) => m.level === 3 && CLUBS.includes(m.org_id)).map((m) => {
    const p = table('people').find((x) => x.id === m.account_id) || {};
    return { id: 'lead:' + m.org_id + ':' + m.account_id, club_id: m.org_id, name: m.name, role: m.position, initials: m.initials, gradient: p.avatar_gradient };
  }));
};

/* friends: the ids of this person's friends. birthdayOf: a person's own choice of date, which comes before the loaded one. */
export function visibleTo(user, table, friendIds, birthdayOf) {
  const me = table('accounts').find((a) => a.id === user);
  if (!me) return null;
  const student = me.kind === 'student';
  const mine = (r) => r.account_id === user;

  const friends = new Set(friendIds);

  const inChat = new Set(table('conversation_members').filter(mine).map((m) => m.conversation_id));
  const desks = new Set(table('conversations').filter((c) => c.desk_org && holds(table, user, c.desk_org, 2)).map((c) => c.id));
  const chats = table('conversations').filter((c) => desks.has(c.id) ||
    (student && (c.audience === 'everyone' || c.audience === 'support' || inChat.has(c.id))));
  const seen = new Map(chats.map((c) => [c.id, c]));
  const messages = table('messages').filter((m) => {
    const c = seen.get(m.conversation_id);
    if (!c) return false;
    /* a desk is one conversation, but a private thread for each student */
    return desks.has(c.id) || (c.audience === 'support' ? m.thread_account_id === user : !m.thread_account_id);
  });

  const out = {
    accounts: table('accounts').map((a) => (a.id === user ? a : pick(a, ACCOUNT_CARD))),
    people: table('people').map((p) => (p.id === user || friends.has(p.id) ? { ...pick(p, PERSON_CARD), birthday: birthdayOf(p.id) } : pick(p, PERSON_CARD))),
    profiles: table('profiles').filter((p) => mine(p) || (p.friend_ids || []).includes(user))
      .map((p) => (mine(p) ? p : { account_id: p.account_id, friend_ids: [user] })),
    org_members: rosterFor(table, user),
    /* the preview of a desk is somebody's message, so it goes only to those who can read one */
    conversations: chats.map((c) => (c.audience === 'support' && !messages.some((m) => m.conversation_id === c.id)
      ? { ...c, preview: '', preview_account_id: null } : c)),
    conversation_members: table('conversation_members').filter((m) => seen.has(m.conversation_id))
      .map((m) => (mine(m) ? m : { ...m, unread: 0 })),
    messages,
    notifications: table('notifications').filter((n) => !n.account_id || mine(n)),
    library_loans: table('library_loans').filter(mine),
    su_team: unionTeam(table),
  };
  for (const t of CAMPUS) out[t] = table(t);
  out.club_team = clubTeam(table);
  /* the kitchen needs to know how many to cook for, not who lives in the dormitory */
  const counts = holds(table, user, 'canteen') ? { residents: table('accounts').filter((a) => a.residence === 'dorm').length } : {};
  return { me: user, tables: out, counts };
}

/* An upload replaces whole tables. Passwords are never taken from it: each person sets
   their own with a join code, so a list of issued passwords has nothing to open. */
export function cleanUpload(tables, idOk) {
  if (!tables || typeof tables !== 'object' || Array.isArray(tables)) return { error: 'That file does not hold any tables.' };
  const out = {};
  for (const [name, rows] of Object.entries(tables)) {
    if (!PRIVATE_TABLES.includes(name) && !FILE_TABLES.includes(name)) return { error: 'The portal has no private table called "' + name.slice(0, 40) + '".' };
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) return { error: name + ' is not a list of rows.' };
    out[name] = rows;
  }
  const badFile = (out.media_files || []).find((f) => !/^[0-9a-f]{32}$/.test(f.id) || typeof f.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(f.data));
  if (badFile) return { error: 'The picture "' + String(badFile.id).slice(0, 40) + '" is not in the right form.' };
  if (!Object.keys(out).length) return { error: 'That file does not hold any tables.' };
  if (out.accounts) {
    out.accounts = out.accounts.filter((a) => a.id).map(({ password, ...a }) => ({ ...a, id: String(a.id).toLowerCase() }));
    const bad = out.accounts.find((a) => !idOk(a.id));
    if (bad) return { error: 'The account ID "' + bad.id.slice(0, 20) + '" is not one letter then six digits.' };
  }
  if (out.accounts && out.accounts.some((a) => !['student', 'staff'].includes(a.kind))) return { error: 'Every account must be of the kind student or staff.' };
  const wrong = out.org_members && badRoster(out.org_members);
  if (wrong) return { error: wrong };
  return { tables: out };
}
