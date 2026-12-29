/* BMU's class timetable, read from the public page where the university publishes it.
   EduPage does not let another site's pages read it, so this server does and keeps a copy. */
export const TIMETABLE_PAGE = 'https://bmutimetable.edupage.org';
export const FRESH_MS = 15 * 60000; /* how old a copy may be before EduPage is asked again */
const WAIT_MS = 8000;
const MAX_BYTES = 5 * 1024 * 1024;

/* EduPage files a timetable under the year its school year began, in August. */
export const schoolYear = (day) => Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 8 ? 1 : 0);

async function ask(base, call, args) {
  const r = await fetch(base + '/timetable/server/' + call, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ __args: args, __gsh: '00000000' }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!r.ok) throw new Error('EduPage answered ' + r.status);
  const text = await r.text();
  if (text.length > MAX_BYTES) throw new Error('EduPage sent too much');
  return JSON.parse(text).r;
}

export async function readTimetable(base, day) {
  const { regular } = await ask(base, 'ttviewer.js?__func=getTTViewerData', [null, schoolYear(day)]);
  if (!regular?.default_num) throw new Error('EduPage has no current timetable');
  const { dbiAccessorRes } = await ask(base, 'regulartt.js?__func=regularttGetData', [null, String(regular.default_num)]);
  return parseTimetable(dbiAccessorRes.tables);
}

const text = (v) => String(v ?? '').trim().slice(0, 120);

/* EduPage's tables, joined into one row per class: which groups, when, what, where, with whom. */
export function parseTimetable(tables) {
  const rows = (id) => tables.find((t) => t.id === id)?.data_rows || [];
  const index = (id) => new Map(rows(id).map((r) => [r.id, r]));
  const lessons = index('lessons'), subjects = index('subjects'), rooms = index('classrooms');
  const teachers = index('teachers'), classes = index('classes'), parts = index('groups');
  const periods = new Map(rows('periods').map((p) => [String(p.period), p]));

  const out = [];
  for (const card of rows('cards')) {
    const lesson = lessons.get(card.lessonid), first = periods.get(String(card.period));
    if (!lesson || !first) continue; /* not placed in the week yet */
    const last = periods.get(String(Number(card.period) + (lesson.durationperiods || 1) - 1)) || first;
    const subject = subjects.get(lesson.subjectid) || {};
    const short = text(subject.short);
    const groups = (lesson.classids || []).map((id) => {
      const part = (lesson.groupids || []).map((g) => parts.get(g)).find((g) => g?.classid === id);
      return { name: text(classes.get(id)?.name), part: part && !part.entireclass ? text(part.name) : '' };
    });
    const weeks = String(card.weeks || '');
    [...String(card.days || '')].forEach((on, day) => {
      if (on !== '1') return;
      out.push({
        day, start: text(first.starttime), end: text(last.endtime), groups,
        code: short.replace(/\s*\((LEC|Elec)\)$/i, ''),
        name: text(subject.name).replace(/\s+(\((LEC|Elec)\)|LEC)$/i, ''),
        kind: /\(LEC\)$/i.test(short) ? 'Lecture' : /\(Elec\)$/i.test(short) ? 'Elective' : '',
        room: (card.classroomids || []).map((id) => text(rooms.get(id)?.short)).filter(Boolean).join(', '),
        teacher: (lesson.teacherids || []).map((id) => text(teachers.get(id)?.short).replace(/\./g, ' ')).filter(Boolean).join(', '),
        /* a class held only in some weeks of a cycle */
        weeks: weeks.includes('0') ? 'Week ' + [...weeks].flatMap((w, i) => (w === '1' ? [i + 1] : [])).join(', ') + ' of ' + weeks.length : '',
      });
    });
  }
  if (!out.length) throw new Error('EduPage sent no classes');
  return out.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
}

/* small groups share one column on EduPage, named like "2PM7+2LOG" */
const codes = (name) => name.split('+').map((s) => s.trim().toUpperCase());

export const groupNames = (lessons) => [...new Set(lessons.flatMap((l) => l.groups.flatMap((g) => codes(g.name))))].filter(Boolean).sort();

export function classesOf(lessons, group) {
  const want = String(group || '').trim().toUpperCase();
  return lessons.flatMap(({ groups, ...l }) => {
    const mine = groups.find((g) => codes(g.name).includes(want));
    return mine ? [{ ...l, part: mine.part }] : [];
  });
}
