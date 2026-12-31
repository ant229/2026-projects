// Small helpers for text, times and safe HTML.

export const STROKES = { free: 'freestyle', back: 'backstroke', breast: 'breaststroke', fly: 'butterfly', im: 'IM' };

class Safe { constructor(text) { this.text = text; } toString() { return this.text; } }

const escape = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const render = (value) => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  return value instanceof Safe ? value.text : escape(value);
};
/** Build HTML. Every inserted value is escaped unless it was itself built with html``. */
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, part, i) => out + part + (i < values.length ? render(values[i]) : ''), ''));

/** 10452 hundredths -> "1:44.52" */
export function clock(cs) {
  const minutes = Math.floor(cs / 6000);
  const rest = ((cs - minutes * 6000) / 100).toFixed(2);
  return minutes ? `${minutes}:${rest.padStart(5, '0')}` : rest;
}
/** "1:44.5", "1:44" or "21.3" -> hundredths, or null */
export function readClock(text) {
  const match = /^(?:(\d{1,2}):)?(\d{1,2})(?:\.(\d{1,2}))?$/.exec(String(text).trim());
  if (!match) return null;
  const [, minutes = 0, seconds, fraction = ''] = match;
  if (minutes && seconds > 59) return null;
  return minutes * 6000 + seconds * 100 + Number(fraction.padEnd(2, '0'));
}
export const seconds = (cs) => (cs / 100).toFixed(2);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function day(iso, withYear = true) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ''}`;
}
export const seasonOf = (iso) => Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) >= 9 ? 0 : 1);
/** The class that is in its last year of high school, or about to start it. */
export const seniorClass = (iso) => Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) >= 7 ? 1 : 0);
export const seasonName = (year) => `${year}–${String(year + 1).slice(2)}`;

export const height = (cm) => {
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
};
export const fullName = (s) => `${s.first} ${s.last}`;
export const people = (g, n = 2) => (g === 'M' ? (n === 1 ? 'man' : 'men') : n === 1 ? 'woman' : 'women');
export const count = (n, word, plural = `${word}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? word : plural}`;

/** "200-free-Y" -> { distance: 200, stroke: "free", course: "Y", relay: false } */
export function parseEvent(id) {
  const [distance, ...rest] = id.split('-');
  const course = rest.pop();
  return { distance: Number(distance), stroke: rest.join('-'), course, relay: rest.includes('relay') };
}
/** "200-free-Y" -> "200 free" and "200-free-L" -> "200 free LCM" */
export function eventName(id, showCourse = true) {
  const { distance, stroke, course } = parseEvent(id);
  const name = stroke === 'im' ? 'IM' : stroke.replace('-leg', ' relay leg').replaceAll('-', ' ');
  return `${distance} ${name}${showCourse && course === 'L' ? ' LCM' : ''}`;
}
export const courseName = (course) => (course === 'L' ? 'long course meters' : 'short course yards');
