import { currentLanguage, type Language } from '../../i18n/core';

/**
 * Days of the plan are 'YYYY-MM-DD' strings: they sort as text and mean the same day on every device.
 * All calculations use UTC, so that daylight saving time never moves a day.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function utc(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year, month - 1, date);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The day it is on this device at `now`. */
export function dayOf(now: number): string {
  const local = new Date(now);
  return fromUtc(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()));
}

export function addDays(day: string, count: number): string {
  return fromUtc(utc(day) + count * DAY_MS);
}

/** How many days `to` is after `from`. Negative if it is before. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

/** `count` days in a row, beginning with `first`. */
export function daysFrom(first: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(first, index));
}

/** 1 to 12 */
export function monthOf(day: string): number {
  return Number(day.slice(5, 7));
}

/** The month `count` months after `month`, both 1 to 12. */
export function addMonths(month: number, count: number): number {
  return ((((month - 1 + count) % 12) + 12) % 12) + 1;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function format(day: string, options: Intl.DateTimeFormatOptions, language: Language): string {
  const key = `${language}:${JSON.stringify(options)}`;
  let formatter = formats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', { ...options, timeZone: 'UTC' });
    formats.set(key, formatter);
  }
  return formatter.format(utc(day));
}

/** "Mon" */
export function weekdayShort(day: string, language: Language = currentLanguage()): string {
  return format(day, { weekday: 'short' }, language);
}

/** "Monday" */
export function weekdayLong(day: string, language: Language = currentLanguage()): string {
  return format(day, { weekday: 'long' }, language);
}

/** 11 */
export function dayOfMonth(day: string): number {
  return Number(day.slice(8, 10));
}

/** "Mon 11", in German "Mo 11." */
export function shortDay(day: string, language: Language = currentLanguage()): string {
  return `${weekdayShort(day, language)} ${dayOfMonth(day)}${language === 'de' ? '.' : ''}`;
}

/** "Monday, 11 January" */
export function longDay(day: string, language: Language = currentLanguage()): string {
  return format(day, { weekday: 'long', day: 'numeric', month: 'long' }, language);
}

/** "11 Jan" */
export function dayAndMonth(day: string, language: Language = currentLanguage()): string {
  return format(day, { day: 'numeric', month: 'short' }, language);
}

/** "January" for 1 */
export function monthName(month: number, language: Language = currentLanguage()): string {
  return format(`2001-${String(month).padStart(2, '0')}-01`, { month: 'long' }, language);
}

/** "Jan" for 1 */
export function monthShort(month: number, language: Language = currentLanguage()): string {
  return format(`2001-${String(month).padStart(2, '0')}-01`, { month: 'short' }, language);
}
