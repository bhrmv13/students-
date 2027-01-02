/* The lists an office keeps on its own student page: tickets, jobs, books, films, menus.
   data/ holds the rows the portal came with. Here are only the rows an office added, changed or took away,
   which every page lays over those. The forms for them are in assets/js/lists.js, and the tests check that
   both name the same fields. */

const text = (max, need) => ({ max, need: !!need });
const need = (max) => text(max, true);
const num = (min, max) => ({ num: [min, max], need: true });
const maybe = (min, max) => ({ num: [min, max] });
const day = { re: /^\d{4}-\d\d-\d\d$/, need: true };
const time = { re: /^([01]\d|2[0-3]):[0-5]\d$/, need: true };
const monday = { re: day.re, need: true };
const link = { re: /^https:\/\/[^\s"'<>]{3,290}$/ };
const one = (...of) => ({ of, need: true });

/* org: who keeps it, or '*' for any office and club (each only its own rows).
   own: only that organisation reads it. marks: what students pressed on a row goes with it.
   parts: the list whose rows belong to a row here, and the field that says so; they go with it too. */
export const LISTS = {
  calendar_events: { org: '*', fields: { title: need(120), date: day, time_label: text(60), detail: text(600), category: one('social', 'academic', 'deadline'), link_url: link } },
  su_tickets: { org: 'su', fields: { title: need(100), emoji: text(8), date: day, time, place: need(80), description: text(600), price_value: num(0, 100000000), capacity: maybe(1, 100000) } },
  revision_sessions: { org: 'su', marks: 'seat', fields: { title: need(120), course: text(80), host_name: text(80), date: day, time, until: time, location: need(80), capacity: num(1, 2000) } },
  su_elections: { org: 'su', fields: { year_label: need(20), winner_name: need(80), ticket_name: text(80), also_stood: text(400) } },
  sport_facilities: { org: 'sports', fields: { name: need(80), emoji: text(8), venue: need(80), category: one('court', 'pitch', 'pool', 'studio'), capacity: text(60), price_label: text(60), open_from: time, open_to: time } },
  sport_classes: { org: 'sports', fields: { title: need(60), day: one('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'), time, until: time, place: text(60) } },
  jobs: { org: 'career', marks: 'job', fields: { title: need(120), company: need(80), job_type: one('internship', 'fulltime', 'remote'), place: text(60), description: text(1500), deadline: day, link_url: link } },
  library_items: { org: 'lrc', fields: { title: need(160), author: need(120), format: one('Textbook', 'Journal', 'Report', 'Other'), tag: one('Business', 'Finance', 'Tech', 'History', 'Research', 'Journals'), copies: num(0, 1000) } },
  journal_articles: { org: 'newspaper', marks: 'rating', fields: { title: need(160), category: one('news', 'lifestyle', 'studies', 'issues'), authors: text(160), excerpt: need(6000) } },
  movie_nominees: { org: 'movie', marks: 'film', fields: { title: need(100), year: num(1880, 2100), director: text(80), genre: text(60), synopsis: text(400) } },
  communities: { org: 'volunteers', fields: { title: need(80), emoji: text(8), about: text(200), meets: text(80) } },
  academic_quizzes: { org: 'intellectual', marks: 'quiz', parts: ['quiz_questions', 'quiz_id'], fields: { title: need(100), week_label: text(40), duration_label: text(20), prize_label: text(30) } },
  quiz_questions: { org: 'intellectual', fields: { quiz_id: need(60), question: need(300), a: need(120), b: need(120), c: text(120), d: text(120), correct: one('a', 'b', 'c', 'd') } },
  clubs: { org: 'clubs', fields: { name: need(80), emoji: text(8), category: one('Academic', 'Arts & Media', 'Sports', 'Others'), description: text(600), schedule: text(120), location: text(120) } },
  canteen_weeks: { org: 'canteen', parts: ['canteen_menu', 'week_id'], fields: { starts_on: monday } },
  canteen_menu: { org: 'canteen', fields: { week_id: need(60), day: one('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'), service: one('lunch', 'dinner'), serves_from: time, serves_to: time, mains: need(400), sides: text(400), salads: text(400) } },
  canteen_services: { org: ['canteen', 'cafeteria'], fields: { name: need(80), days: need(40), from: time, to: time, cost_note: text(120), blurb: text(400) } },
  cafeteria_items: { org: 'cafeteria', fields: { name: need(80), emoji: text(8), category: one('hot-drinks', 'cold-drinks', 'bakery', 'snacks', 'hot-food'), price_value: num(0, 10000000) } },
  catering_stock: { org: ['canteen', 'cafeteria'], own: true, fields: { item: need(80), unit: need(20), qty: num(0, 1000000), par: num(0, 1000000) } },
};
export const MAX_ROWS = 400; /* of one organisation in one list */

export const keeps = (list, org) => list.org === '*' ? org !== 'student' : [].concat(list.org).includes(org);

/* 2027-02-30 reads as a day in March, so it does not come back the same */
export const realDay = (v) => { const d = new Date(v + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; };

/* What is wrong with a row, or the row with only its known fields. */
export function cleanRow(list, sent) {
  const row = {};
  for (const [name, f] of Object.entries(list.fields)) {
    const raw = sent?.[name], v = typeof raw === 'string' ? raw.trim() : raw;
    if (v === undefined || v === null || v === '') {
      if (f.need) return { error: 'Something required is still empty.' };
      continue;
    }
    if (f.num) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < f.num[0] || n > f.num[1]) return { error: 'Use a whole number from ' + f.num[0] + ' to ' + f.num[1] + '.' };
      row[name] = n;
      continue;
    }
    if (typeof v !== 'string') return { error: 'This is not in the right form.' };
    if (f.max && v.length > f.max) return { error: 'That is too long. The limit is ' + f.max + ' characters.' };
    if (f.re && !f.re.test(v)) return { error: f === link ? 'A link must start with https://' : 'That date or time is not in the right form.' };
    if (f.of && !f.of.includes(v)) return { error: 'Choose one of the options.' };
    if ((f === day || f === monday) && !realDay(v)) return { error: 'That day does not exist.' };
    if (f === monday && new Date(v + 'T00:00:00Z').getUTCDay() !== 1) return { error: 'A menu week begins on a Monday.' };
    row[name] = v;
  }
  const from = row.time || row.open_from || row.serves_from || row.from, to = row.until || row.open_to || row.serves_to || row.to;
  if (from && to && to <= from) return { error: 'It has to end after it starts.' };
  if (row.correct && !row[row.correct]) return { error: 'The right answer is one you left empty.' };
  return { row };
}
