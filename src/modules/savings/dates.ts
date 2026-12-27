import type { Language } from '../../i18n/core';

const locale = (language: Language) => (language === 'de' ? 'de-DE' : 'en-GB');

/** "12 Dec", with the year if it is not the current one. */
export function dayText(time: number, now: number, language: Language): string {
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(locale(language), { day: 'numeric', month: 'short', ...(!sameYear && { year: 'numeric' }) });
}

/** '2027-06' -> "Jun 2027" */
export function monthText(month: string, language: Language): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(year, number - 1).toLocaleDateString(locale(language), { month: 'short', year: 'numeric' });
}

export function monthNames(language: Language): string[] {
  return Array.from({ length: 12 }, (_, index) => new Date(2027, index).toLocaleDateString(locale(language), { month: 'short' }));
}

/** '2027-06' -> "June" */
export function monthName(month: string, language: Language): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(year, number - 1).toLocaleDateString(locale(language), { month: 'long' });
}

/** '2027-06' -> "Jun", without the dot that German adds. */
export function shortMonth(month: string, language: Language): string {
  return monthNames(language)[Number(month.slice(5)) - 1].replace('.', '');
}
