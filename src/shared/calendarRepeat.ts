/**
 * Repeating calendar events (owner, 2026-12-24): the few patterns a member may
 * set, read and written as Google's RRULE lines, and the clock arithmetic a
 * series needs. A series keeps its clock time when the clocks change, so its
 * times move as clock times in its own zone, never as moments.
 */
export const REPEATS = {
  daily: 'FREQ=DAILY',
  weekly: 'FREQ=WEEKLY',
  every_2_weeks: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY',
  yearly: 'FREQ=YEARLY'
} as const;
export type Repeats = keyof typeof REPEATS;
export const MAX_REPEAT_COUNT = 730;

const DAY_MS = 86_400_000;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export const isDay = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** False for a date that is not on the calendar: JavaScript reads February 30
 *  as March 2, which nobody asked for. Text that starts with no date passes. */
export function realDate(v: string): boolean {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(v)?.[0];
  if (!day) return true;
  const at = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === day;
}

export function validZone(timeZone: string): boolean {
  try { new Date(0).toLocaleString('sv-SE', { timeZone }); return true; } catch { return false; }
}

/** The clock in a zone at a moment, as milliseconds of that clock time. */
const clockAt = (ms: number, timeZone?: string): number => Date.parse(`${new Date(ms).toLocaleString('sv-SE', timeZone ? { timeZone } : {}).replace(' ', 'T')}Z`);

/** The moment a start or end names. One written with no offset is that clock
 *  time in the event's own zone, which is how Google takes it. */
export function momentOf(v: string, timeZone?: string): Date {
  const d = new Date(v);
  if (!timeZone || Number.isNaN(d.getTime()) || /(?:z|[+-]\d{2}:?\d{2})$/i.test(v)) return d;
  const clock = Date.parse(`${v}Z`);
  let at = clock;
  // Twice, so a time just after the clocks change lands right.
  try { for (let i = 0; i < 2; i++) at += clock - clockAt(at, timeZone); } catch { return d; }
  return Number.isNaN(at) ? d : new Date(at);
}

/** A start or end as a clock time in its zone, for adding and comparing. */
function clockOf(v: string, timeZone?: string): number {
  return isDay(v) ? Date.parse(`${v}T00:00:00Z`) : clockAt(momentOf(v, timeZone).getTime(), timeZone);
}
const clockText = (ms: number, day: boolean): string => new Date(ms).toISOString().slice(0, day ? 10 : 19);

export interface RepeatRule {
  freq: string;
  interval: number;
  /** BYDAY as written: WE, or 2WE for the second Wednesday. */
  days: string[];
  /** The last day (or moment) it may fall on. */
  until?: string;
  count?: number;
  /** Any other BY part, such as BYMONTHDAY. */
  other: boolean;
}

const partsOf = (line: string): Array<[string, string]> => line.replace(/^RRULE:/i, '').split(';').filter(Boolean).map((p) => { const i = p.indexOf('='); return [p.slice(0, i).toUpperCase(), p.slice(i + 1)]; });
const lineOf = (parts: Array<[string, string]>): string => `RRULE:${parts.map(([k, v]) => `${k}=${v}`).join(';')}`;
const isRule = (l: string): boolean => /^RRULE:/i.test(l);

/** The one rule in an event's recurrence lines; null when it has several, or
 *  adds dates of its own, so no short sentence would be true of it. */
export function parseRepeat(lines: readonly string[] | undefined): RepeatRule | null {
  const rules = (lines ?? []).filter(isRule);
  if (rules.length !== 1 || (lines ?? []).some((l) => /^(RDATE|EXRULE)/i.test(l))) return null;
  const p = new Map(partsOf(rules[0]));
  const freq = p.get('FREQ')?.toUpperCase();
  if (!freq) return null;
  const until = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(p.get('UNTIL') ?? '');
  const count = Number(p.get('COUNT'));
  return {
    freq, interval: Math.max(1, Number(p.get('INTERVAL')) || 1),
    days: (p.get('BYDAY') ?? '').toUpperCase().split(',').filter(Boolean),
    ...(until ? { until: `${until[1]}-${until[2]}-${until[3]}${until[4] ? `T${until[4]}:${until[5]}:${until[6]}Z` : ''}` } : {}),
    ...(count > 0 ? { count } : {}),
    other: [...p.keys()].some((k) => k.startsWith('BY') && k !== 'BYDAY')
  };
}

/** The same lines whatever order their parts are in, to compare two. */
export const repeatKey = (lines: readonly string[] | undefined): string => (lines ?? []).map((l) => (isRule(l) ? lineOf(partsOf(l).sort(([a], [b]) => (a < b ? -1 : 1))).toUpperCase() : l)).sort().join('\n');

export interface RepeatEnd { until?: string; count?: number }

/** The last day as Google wants it: a day for an all day event, else the end
 *  of that day in the event's zone, in UTC. */
function endPart(end: RepeatEnd, start: string, timeZone?: string): Array<[string, string]> {
  if (end.count) return [['COUNT', String(end.count)]];
  if (!end.until) return [];
  if (isDay(start)) return [['UNTIL', end.until.replace(/-/g, '')]];
  return [['UNTIL', momentOf(`${end.until}T23:59:59`, timeZone).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z']];
}

export const repeatLine = (repeats: Repeats, end: RepeatEnd, start: string, timeZone?: string): string => lineOf([...partsOf(REPEATS[repeats]), ...endPart(end, start, timeZone)]);

/** An existing series with a new end, its pattern kept. */
export const withRepeatEnd = (lines: readonly string[], end: RepeatEnd, start: string, timeZone?: string): string[] => lines.map((l) => (isRule(l) ? lineOf([...partsOf(l).filter(([k]) => k !== 'UNTIL' && k !== 'COUNT'), ...endPart(end, start, timeZone)]) : l));

/** The day a start falls on in its zone. */
export const dayIn = (v: string, timeZone?: string): string => clockText(clockOf(v, timeZone), true);
export const weekdayIn = (v: string, timeZone?: string): number => new Date(clockOf(v, timeZone)).getUTCDay();

/**
 * The recurrence lines of a series whose dates move by `by` of clock time.
 * Google keeps a skipped date (EXDATE), an added one (RDATE) and the last day
 * as moments of their own: left behind, a skipped date comes back for the
 * guests and the last one is lost (0.7.4 ship review). Null when a line can't
 * be read, so it is never sent on half moved.
 */
function moveLines(lines: readonly string[], first: number, by: number, day: boolean, from?: string, to?: string): string[] | null {
  if (by === 0 && from === to) return [...lines];
  const compact = (v: string): string => v.replace(/[-:]/g, '');
  const days = Date.parse(clockText(first + by, true)) - Date.parse(clockText(first, true));
  const clockIn = (v: string, zone?: string): number | null => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/i.exec(v.trim());
    if (!m) return null;
    const at = m[4] ? clockOf(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7].toUpperCase()}`, zone) : Date.parse(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
    return Number.isNaN(at) ? null : at;
  };
  const out: string[] = [];
  for (const l of lines) {
    const dates = /^(EXDATE|RDATE)((?:;[^:]*)?):(.*)$/i.exec(l);
    if (dates) {
      const own = /;TZID=([^;]+)/i.exec(dates[2])?.[1];
      if (own && !validZone(own)) return null;
      const moved: string[] = [];
      for (const v of dates[3].split(',')) {
        const timed = /T/i.test(v);
        const at = clockIn(v, own ?? from);
        if (at === null || timed === day) return null;
        // Read in the zone it is written in, moved in the series' own.
        const clock = timed && own && from && own !== from ? clockAt(momentOf(clockText(at, false), own).getTime(), from) : at;
        moved.push(compact(clockText(clock + by, day)));
      }
      out.push(`${dates[1]}${day ? ';VALUE=DATE' : to ? `;TZID=${to}` : ''}:${moved.join(',')}`);
      continue;
    }
    const until = isRule(l) ? partsOf(l).find(([k]) => k === 'UNTIL')?.[1] : undefined;
    if (until === undefined) { out.push(l); continue; }
    const at = clockIn(until, from);
    if (at === null) return null;
    // The last day a date can fall on, then the same number of days on.
    const midnight = Date.parse(clockText(at, true));
    const last = midnight - (/T/i.test(until) && at - midnight < first - Date.parse(clockText(first, true)) ? DAY_MS : 0);
    if (!days && last === midnight && from === to && (day || !/T/i.test(until) || at - midnight >= first + by - Date.parse(clockText(first + by, true)))) { out.push(l); continue; }
    const [[, end]] = endPart({ until: clockText(last + days, true) }, day ? clockText(first, true) : '', to);
    out.push(lineOf(partsOf(l).map(([k, v]) => [k, k === 'UNTIL' ? end : v])));
  }
  return out;
}

export type SeriesMove =
  | { ok: true; start?: string; end?: string; recurrence?: string[] }
  | { ok: false; why: 'kind' | 'far' | 'pattern' };

/**
 * A new time for one date, made the new time of the whole series: every date
 * moves by the same amount of clock time. `slot` is when that date falls in
 * the pattern, `given` the new time the member gave for it. Refused when the
 * new time is a whole repeat away (it was meant for another date), or when it
 * moves the day of a pattern that names several days.
 */
export function moveSeries(series: { start: string; end: string; timeZone?: string; recurrence: readonly string[] }, slot: string, given: { start?: string; end?: string; timeZone?: string }): SeriesMove {
  const day = isDay(series.start);
  if ([given.start, given.end].some((v) => v !== undefined && isDay(v) !== day)) return { ok: false, why: 'kind' };
  const zone = given.timeZone ?? series.timeZone;
  const first = clockOf(series.start, series.timeZone);
  const last = clockOf(series.end, series.timeZone);
  const from = clockOf(slot, series.timeZone);
  const by = given.start === undefined ? 0 : clockOf(given.start, zone) - from;
  const endBy = given.end === undefined ? 0 : clockOf(given.end, zone) - (from + last - first);
  const rule = parseRepeat(series.recurrence);
  const far = DAY_MS * (rule?.freq === 'YEARLY' ? 365 : rule?.freq === 'MONTHLY' ? 28 : 7) * (rule?.interval ?? 1);
  if (Math.abs(by) >= far || Math.abs(endBy) >= far) return { ok: false, why: 'far' };
  const out: SeriesMove = {
    ok: true,
    ...(given.start !== undefined ? { start: clockText(first + by, day) } : {}),
    ...(given.end !== undefined ? { end: clockText(last + endBy, day) } : {})
  };
  const newZone = given.start !== undefined ? zone : series.timeZone;
  const lines = moveLines(series.recurrence, first, by, day, series.timeZone, newZone);
  if (!lines) return { ok: false, why: 'pattern' };
  const moved = (next: string[]): SeriesMove => (next.some((l, i) => l !== series.recurrence[i]) ? { ...out, recurrence: next } : out);
  if (clockText(first, true) === clockText(first + by, true)) return moved(lines);
  // Another day: a pattern that names its day has to name the new one.
  if (!rule || rule.other || rule.days.length > 1) return { ok: false, why: 'pattern' };
  if (!rule.days.length) return moved(lines);
  if (rule.freq !== 'WEEKLY' || rule.days[0] !== WEEKDAYS[new Date(first).getUTCDay()]) return { ok: false, why: 'pattern' };
  const to = WEEKDAYS[new Date(first + by).getUTCDay()];
  return moved(lines.map((l) => (isRule(l) ? lineOf(partsOf(l).map(([k, v]) => [k, k === 'BYDAY' ? to : v])) : l)));
}
