/* Who holds which position, and who may give one. This file is the only place that decides it.
     level 1  member   sees the console, its roster and what is public anyway
     level 2  officer  also reads and answers what students send, and makes the daily changes
     level 3  lead     also publishes, and manages the people of the organisation
   Positions come from the org_members table the owner loads. A change made later, by a lead or on the admin
   page, is a row in roles and comes before the loaded one, so loading a file again does not undo it. */

export const ROLES_SQL = `
  CREATE TABLE IF NOT EXISTS roles(
    user TEXT NOT NULL, org TEXT NOT NULL, level INTEGER NOT NULL,  -- 0: taken away
    position TEXT NOT NULL, by TEXT, at INTEGER NOT NULL, PRIMARY KEY(user, org)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS role_log(
    at INTEGER NOT NULL, by TEXT, user TEXT NOT NULL, org TEXT NOT NULL, before INTEGER NOT NULL, level INTEGER NOT NULL, position TEXT NOT NULL);
`;

/* Every organisation with a console. A test compares this with data/orgs.json and data/clubs.json. */
export const OFFICES = ['helpdesk', 'su', 'wellbeing', 'sports', 'career', 'lrc', 'canteen', 'cafeteria', 'clubs'];
export const CLUBS = ['finance', 'analytics', 'intellectual', 'football', 'media', 'newspaper', 'music', 'dance', 'vocal', 'cybersport',
  'math', 'books', 'boardgames', 'movie', 'debate', 'podcast', 'volunteers', 'german', 'yoga', 'art', 'sat', 'drama', 'korean', 'chess',
  'acca', 'spanish', 'turkish', 'volleyball', 'basketball', 'tabletennis', 'padel', 'running', 'ultras', 'f1', 'helpinghands',
  'hearthands', 'medclowns', 'eco'];
export const isOrg = (org) => OFFICES.includes(org) || CLUBS.includes(org);
const MAX_POSITION = 60;

export const levelOf = (table, user, org) =>
  table('org_members').reduce((n, m) => (m.account_id === user && m.org_id === org ? Math.max(n, m.level) : n), 0);
export const holds = (table, user, org, level = 1) => levelOf(table, user, org) >= level;

/* The rows somebody may see: their own, and the roster of every organisation they belong to. */
export function rosterFor(table, user) {
  const rows = table('org_members');
  const orgs = new Set(rows.filter((m) => m.account_id === user && m.org_id !== 'student').map((m) => m.org_id));
  return rows.filter((m) => m.account_id === user || orgs.has(m.org_id));
}

/* The highest level this person may give or take away there; 0 is none. A lead names officers and members,
   and the clubs office names the leads of clubs. Leads of an office are named by the owner. */
export function mayGive(table, user, org) {
  if (CLUBS.includes(org) && holds(table, user, 'clubs', 3)) return 3;
  return isOrg(org) && holds(table, user, org, 3) ? 2 : 0;
}

/* What is wrong with a loaded org_members table, or null. */
export function badRoster(rows) {
  const seen = new Set();
  for (const m of rows) {
    const who = String(m.account_id).slice(0, 20) + ' in "' + String(m.org_id).slice(0, 20) + '"';
    if (m.org_id !== 'student' && !isOrg(m.org_id)) return 'There is no organisation for ' + who + '.';
    if (![1, 2, 3].includes(m.level)) return 'The level of ' + who + ' must be 1, 2 or 3.';
    const key = m.account_id + ' ' + m.org_id;
    if (seen.has(key)) return 'There are two rows for ' + who + '.';
    seen.add(key);
  }
  return null;
}

export class Roles {
  constructor(campus, Refusal) { this.c = campus; this.Refusal = Refusal; }
  no(text) { throw new this.Refusal(text); }

  /* the loaded rows with the later changes over them, without people who have no account */
  over(loaded) {
    const changes = this.c.all('SELECT * FROM roles'), changed = new Set(changes.map((r) => r.user + ' ' + r.org));
    return loaded.filter((m) => this.c.account(m.account_id) && !changed.has(m.account_id + ' ' + m.org_id))
      .concat(changes.filter((r) => r.level && this.c.account(r.user)).map((r) => {
        const a = this.c.account(r.user);
        return { id: 'role:' + r.org + ':' + r.user, org_id: r.org, account_id: r.user, name: a.name, initials: a.initials, position: r.position, level: r.level };
      }));
  }

  /* by: the person who does it, or null for the owner with the admin key */
  change(by, b) {
    const org = String(b.org || ''), id = String(b.id || '').trim().toLowerCase(), level = Number(b.level);
    const table = (t) => this.c.table(t);
    if (!isOrg(org)) this.no('There is no such organisation.');
    if (b.level === undefined || b.level === null || ![0, 1, 2, 3].includes(level)) this.no('Choose an access level.');
    const before = levelOf(table, id, org);
    if (by !== null) {
      const most = mayGive(table, by, org);
      if (!most) this.no('Only a lead can manage people here.');
      if (id === by) this.no('You cannot change your own access.');
      if (Math.max(before, level) > most) {
        this.no(CLUBS.includes(org) ? 'Only the clubs office can appoint or change a club lead.' : 'Only the owner of the portal can appoint or change a lead here.');
      }
    }
    if (!this.c.account(id)) this.no('Nobody with that ID has an account here.');
    if (!level && !before) this.no('This person has no position here.');
    const position = level ? String(b.position ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim() : '';
    if (level && !position) this.no('Write what this person does, such as Event Officer.');
    if (position.length > MAX_POSITION) this.no('The position can have up to ' + MAX_POSITION + ' characters.');
    const now = Date.now();
    this.c.ctx.storage.transactionSync(() => {
      this.c.sql.exec('INSERT OR REPLACE INTO roles(user,org,level,position,by,at) VALUES(?,?,?,?,?,?)', id, org, level, position, by, now);
      this.c.sql.exec('INSERT INTO role_log(at,by,user,org,before,level,position) VALUES(?,?,?,?,?,?,?)', now, by, id, org, before, level, position);
    });
    this.c.tables.delete('org_members');
    this.c.syncRooms(id);
    this.c.shared.tell('role');
  }

  /* for the owner: everybody with a position, and the last changes */
  list() {
    const name = (id) => (id ? this.c.account(id)?.name || id : 'Owner');
    return { orgs: [...OFFICES, ...CLUBS],
      people: this.c.table('org_members').filter((m) => m.org_id !== 'student').map((m) => ({ id: m.account_id, name: name(m.account_id), org: m.org_id, level: m.level, position: m.position }))
        .sort((a, b) => a.org.localeCompare(b.org) || b.level - a.level),
      log: this.c.all('SELECT * FROM role_log ORDER BY at DESC LIMIT 30').map((r) => ({ ...r, by: name(r.by), name: name(r.user) })) };
  }
  /* somebody taken off the accounts gets no old access back if the ID is ever loaded again */
  dropLeavers() {
    const known = new Set(this.c.table('accounts').map((a) => a.id));
    for (const r of this.c.all('SELECT DISTINCT user FROM roles')) if (!known.has(r.user)) this.c.sql.exec('DELETE FROM roles WHERE user=?', r.user);
    this.c.tables.delete('org_members');
  }
  forget(id) {
    this.c.sql.exec('DELETE FROM roles WHERE user=?', id);
    this.c.sql.exec('DELETE FROM role_log WHERE user=?', id);
  }
}
