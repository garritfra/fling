import { currentLanguage, translators, type Language } from '../i18n/core';

/**
 * Days without a time, as "2026-12-31". They sort like text. For calculating and formatting they become noon in UTC, so
 * that neither the time zone of the device nor daylight saving time shifts them.
 */

const toDate = (day: string) => new Date(`${day}T12:00:00Z`);
const fromDate = (date: Date) => date.toISOString().slice(0, 10);

/** The day it is on this device. */
export function dayOf(date: Date): string {
  return fromDate(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12)));
}

export function addDays(day: string, count: number): string {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return fromDate(date);
}

/** The first day of the month that is `count` months later. */
export function addMonths(day: string, count: number): string {
  const date = toDate(day);
  date.setUTCMonth(date.getUTCMonth() + count, 1);
  return fromDate(date);
}

/** The days of a month in weeks from Monday to Sunday. `undefined` where a week belongs to another month. */
export function weeksOf(day: string): (string | undefined)[][] {
  const first = addMonths(day, 0);
  const before = (toDate(first).getUTCDay() + 6) % 7;
  const weeks: (string | undefined)[][] = [];
  for (let monday = addDays(first, -before); monday < addMonths(day, 1); monday = addDays(monday, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (d.slice(0, 7) === first.slice(0, 7) ? d : undefined)),
    );
  }
  return weeks;
}

const formats = {
  date: { weekday: 'short', day: 'numeric', month: 'short' },
  dateWithYear: { day: 'numeric', month: 'short', year: 'numeric' },
  full: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  month: { month: 'long', year: 'numeric' },
  weekday: { weekday: 'short' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

const formatters = new Map<string, Intl.DateTimeFormat>();

export function formatDay(day: string, format: keyof typeof formats, language: Language = currentLanguage()): string {
  const key = `${language}:${format}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { ...formats[format], timeZone: 'UTC' });
    formatters.set(key, formatter);
  }
  return formatter.format(toDate(day));
}

/** "Fri 8 Jan". The year only if it is far enough away to be mistaken. */
export function shortDay(day: string, today: string, language: Language = currentLanguage()): string {
  const far = Math.abs(toDate(day).getTime() - toDate(today).getTime()) > 300 * 24 * 3600_000;
  return formatDay(day, far ? 'dateWithYear' : 'date', language);
}

/** "Today", "Tomorrow", "Yesterday" or the date. */
export function relativeDay(day: string, today: string, language: Language = currentLanguage()): string {
  const t = translators[language];
  if (day === today) return t('day.today');
  if (day === addDays(today, 1)) return t('day.tomorrow');
  if (day === addDays(today, -1)) return t('day.yesterday');
  return shortDay(day, today, language);
}
