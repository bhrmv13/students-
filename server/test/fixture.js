/* Invented people for the tests, small enough to read. Not the portal's data. */
const [A, T, D, M] = ['u050001', 'u050012', 'u050019', 'u040033'];
const student = (id, name, residence) => ({ id, bmu_id: id, name, initials: name.slice(0, 2), password: 'the-issued-one', kind: 'student', residence });
const staff = (id, name) => ({ id, bmu_id: null, name, initials: name.slice(0, 2), password: 'the-issued-one', kind: 'staff', residence: null });
const person = (id, name, birthday) => ({ id, name, email: name.toLowerCase() + '@example.com', birthday, phone: '000', role: 'Student' });
const hat = (id, account_id, org_id, level) => ({ id, account_id, org_id, level, name: account_id, position: 'x' });
const inChat = (conversation_id, account_id) => ({ id: conversation_id + account_id, conversation_id, account_id, unread: 1 });
const chat = (id, category, audience, more) => ({ id, category, audience, title: id, preview: '', ...more });
const said = (id, conversation_id, account_id, text, thread_account_id = null) => ({ id, conversation_id, account_id, text, thread_account_id });

export const TABLES = {
  accounts: [
    { id: '', name: 'Owner', password: '', login_enabled: false, kind: 'admin' },
    student(A, 'Ann', 'dorm'), student(T, 'Tom', 'off_campus'), student(D, 'Dan', 'dorm'), student(M, 'May', 'off_campus'),
    staff('s010001', 'Help'), staff('s010002', 'Late'), staff('s040001', 'Career'), staff('s060001', 'Cook'),
    staff('s070001', 'Clubs'), staff('s070002', 'Looker'), { ...staff('s090001', 'Off'), login_enabled: false },
  ],
  people: [person(A, 'Ann', '03-15'), person(T, 'Tom', '09-02'), person(D, 'Dan', '01-01')],
  profiles: [{ account_id: A, phone: '+998 90', friend_ids: [T] }],
  org_members: [
    hat('1', A, 'student', 1), hat('2', T, 'student', 1), hat('3', D, 'student', 1), hat('4', M, 'student', 1),
    hat('5', 's010001', 'helpdesk', 3), hat('6', 's010002', 'helpdesk', 2), hat('7', 's040001', 'career', 3),
    hat('8', 's060001', 'canteen', 3), hat('9', 's070001', 'clubs', 3), hat('10', 's070002', 'clubs', 1),
    hat('11', T, 'su', 3), hat('12', 's010002', 'su', 3),
  ],
  conversations: [
    chat('g2301', 'academic', 'members'), chat('dan', 'personal', 'members', { preview: 'between A and D' }),
    chat('bmufamily', 'official', 'everyone'),
    chat('helpdesk', 'official', 'support', { desk_org: 'helpdesk', preview: 'my card is lost', preview_account_id: A }),
    chat('careeradvisor', 'official', 'support', { desk_org: 'career' }),
  ],
  conversation_members: [inChat('g2301', A), inChat('g2301', T), inChat('g2301', D), inChat('dan', A), inChat('dan', D)],
  messages: [
    said('m1', 'g2301', T, 'hello class'), said('m2', 'dan', D, 'between A and D'),
    said('m3', 'bmufamily', 's010001', 'for everyone'), said('m4', 'helpdesk', A, 'my card is lost', A),
  ],
  notifications: [{ id: 'n1', account_id: A, text: 'note to A' }, { id: 'n2', account_id: null, text: 'to all' }],
  library_loans: [{ id: 'l1', account_id: A, title: 'loan of A' }],
};

/* A small timetable in the shape EduPage sends. */
export const EDUPAGE = { tables: [
  { id: 'periods', data_rows: [1, 2, 3].map((n) => ({ id: String(n), period: String(n), starttime: '1' + n + ':00', endtime: '1' + (n + 1) + ':00' })) },
  { id: 'classes', data_rows: [{ id: '*1', name: '2AF3' }, { id: '*2', name: '2PM7+2LOG' }] },
  { id: 'subjects', data_rows: [{ id: '*1', name: 'Introduction to Finance LEC', short: 'FIN201 (LEC)' }, { id: '*2', name: 'Intro to Python (Elec)', short: 'ICT201 (Elec)' }] },
  { id: 'teachers', data_rows: [{ id: '*1', short: 'Ann.B' }] },
  { id: 'classrooms', data_rows: [{ id: '*1', short: 'D201' }] },
  { id: 'groups', data_rows: [{ id: '*1', name: 'Entire class', classid: '*1', entireclass: true }, { id: '*2', name: 'Entire class', classid: '*2', entireclass: true }, { id: '*3', name: 'PYTHON', classid: '*2', entireclass: false }] },
  { id: 'lessons', data_rows: [
    { id: '*1', subjectid: '*1', teacherids: ['*1'], classids: ['*1', '*2'], groupids: ['*1', '*2'], durationperiods: 1 },
    { id: '*2', subjectid: '*2', teacherids: [], classids: ['*2'], groupids: ['*3'], durationperiods: 2 }] },
  { id: 'cards', data_rows: [
    { id: '*1', lessonid: '*1', period: '3', days: '01000', weeks: '1', classroomids: ['*1'] },
    { id: '*2', lessonid: '*2', period: '1', days: '10000', weeks: '10', classroomids: [] },
    { id: '*3', lessonid: '*2', period: '', days: '', weeks: '1', classroomids: [] }] },
] };
