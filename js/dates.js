// Dates are plain local 'YYYY-MM-DD' strings. Weeks run Monday to Sunday.
const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Noon keeps daylight-saving changes from shifting the day.
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };

// A day ends at 4 am, so a meal before sleep still counts for the day you are finishing.
export const DAY_START_HOUR = 4;
export const today = (now = new Date()) => {
  const d = new Date(now);
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  return iso(d);
};
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekday = s => (parse(s).getDay() + 6) % 7; // 0 = Monday
export const monday = s => addDays(s, -weekday(s));
export const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
export const weekNo = (s, start) => Math.floor(diffDays(monday(s), monday(start)) / 7) + 1;

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAYS3 = DAYS.map(d => d.slice(0, 3));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayNum = s => parse(s).getDate();
export const headDate = s => `${DAYS[weekday(s)]} ${dayNum(s)} ${MONTHS[parse(s).getMonth()].slice(0, 3)}`;
export const longDate = s => `${DAYS[weekday(s)]} ${dayNum(s)} ${MONTHS[parse(s).getMonth()]}`;
export const shortDate = s => `${dayNum(s)} ${MONTHS[parse(s).getMonth()].slice(0, 3)}`;
