/* Birthdays belong to the person: they type their own, and it is announced only if they say so. */

const ZONE = 5 * 3600 * 1000; /* Tashkent, which has no summer time */
const DAY = 24 * 3600 * 1000;

export const campusDay = (now = Date.now()) => new Date(now + ZONE).toISOString().slice(0, 10);
/* when it is `hour` o'clock on campus on the day of `now`, or `days` later */
export const campusHour = (hour, days = 0, now = Date.now()) => Date.parse(campusDay(now) + 'T00:00:00Z') - ZONE + hour * 3600 * 1000 + days * DAY;

export function goodDate(md) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(md));
  if (!m) return false;
  const d = new Date(Date.UTC(2024, m[1] - 1, m[2])); /* a leap year, so 29 February is a birthday */
  return d.getUTCMonth() === m[1] - 1 && d.getUTCDate() === Number(m[2]);
}
/* the dates celebrated on a day: 29 February moves to the 28th in other years */
export function datesOn(day) {
  const md = day.slice(5), leap = new Date(day.slice(0, 4) + '-02-29T00:00:00Z').getUTCMonth() === 1;
  return md === '02-28' && !leap ? ['02-28', '02-29'] : [md];
}
export function birthdayText(names) {
  if (names.length === 1) return "Today is " + names[0] + "'s birthday. Send them a message!";
  const some = names.slice(0, 3), rest = names.length - some.length;
  const list = rest ? some.join(', ') + ' and ' + rest + ' more' : some.slice(0, -1).join(', ') + ' and ' + some.at(-1);
  return list + ' have birthdays today. Send them a message!';
}
