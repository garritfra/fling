import type { MealPlanRecipe } from '../../../schema';
import { addMonths, daysBetween, monthOf } from './dates';

/**
 * What the plan learns about a dish from the days it was cooked on: how often it comes back and in
 * which months. Nothing of this is stored. What the household said itself (`MealPlanRecipe`) comes first.
 *
 * The numbers are starting values and not tested in everyday use yet.
 */

/** Assumed until a dish was cooked often enough to have a rhythm of its own. */
export const DEFAULT_RHYTHM_DAYS = 28;
const RHYTHM_COOKINGS = 3;
const RHYTHM_WINDOW_DAYS = 365;
const SEASON_COOKINGS = 4;
const SEASON_HISTORY_DAYS = 365;
/** A dish has a season if all its cookings fall within this many months in a row. */
const SEASON_MONTHS = 6;
/** A dish that takes longer does not fit a day with little time. */
export const QUICK_MINUTES = 30;

export interface Rhythm {
  /** Days between two suggestions. */
  days: number;
  source: 'learned' | 'set' | 'default';
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The usual gap between two cookings in the year before `on`. The median, so that one long break
 * (a summer without soup) does not stretch the rhythm. `cooked` is in ascending order.
 */
export function rhythmOf(cooked: readonly string[], on: string, facts?: MealPlanRecipe): Rhythm {
  if (facts?.everyDays) return { days: facts.everyDays, source: 'set' };
  const recent = cooked.filter((day) => day <= on && daysBetween(day, on) <= RHYTHM_WINDOW_DAYS);
  if (recent.length < RHYTHM_COOKINGS) return { days: DEFAULT_RHYTHM_DAYS, source: 'default' };
  const gaps = recent.slice(1).map((day, index) => daysBetween(recent[index], day));
  return { days: Math.max(1, Math.round(median(gaps))), source: 'learned' };
}

export interface Season {
  /** Months (1 to 12) in which the dish is not suggested, in ascending order. Empty: all year. */
  restMonths: number[];
  source: 'learned' | 'set';
}

/** The shortest run of months that contains all of `months`, as its first month and its length. */
function monthSpan(months: number[]): { first: number; length: number } {
  const sorted = [...new Set(months)].sort((a, b) => a - b);
  let first = sorted[0];
  let widestGap = 0;
  sorted.forEach((month, index) => {
    const next = sorted[(index + 1) % sorted.length];
    const gap = ((next - month + 11) % 12) + 1;
    if (gap > widestGap) {
      widestGap = gap;
      first = next;
    }
  });
  return { first, length: 13 - widestGap };
}

/**
 * The months a dish rests in. Learned once the first cooking is a year back: if the household only
 * ever cooked it within half a year, it is suggested in those months and the one before and after.
 */
export function seasonOf(cooked: readonly string[], on: string, facts?: MealPlanRecipe): Season | undefined {
  if (facts?.restMonths) return { restMonths: [...facts.restMonths].sort((a, b) => a - b), source: 'set' };
  const past = cooked.filter((day) => day <= on);
  if (past.length < SEASON_COOKINGS || daysBetween(past[0], on) < SEASON_HISTORY_DAYS) return undefined;
  const { first, length } = monthSpan(past.map(monthOf));
  if (length > SEASON_MONTHS) return undefined;
  const inSeason = new Set(Array.from({ length: length + 2 }, (_, index) => addMonths(first, index - 1)));
  const restMonths = Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => !inSeason.has(month));
  return { restMonths, source: 'learned' };
}

export function isResting(month: number, season: Season | undefined): boolean {
  return season?.restMonths.includes(month) ?? false;
}

/** "Not at this time of year": the month and the ones around it rest from now on, too. */
export function restAround(month: number, restMonths: readonly number[] = []): number[] {
  const all = new Set([...restMonths, addMonths(month, -1), month, addMonths(month, 1)]);
  return [...all].sort((a, b) => a - b);
}

/** Months as runs, for "December to February": [[12, 2]]. A run can pass the end of the year. */
export function monthRuns(months: readonly number[]): [number, number][] {
  const set = new Set(months);
  if (set.size === 0) return [];
  if (set.size === 12) return [[1, 12]];
  const runs: [number, number][] = [];
  for (let month = 1; month <= 12; month++) {
    // A run begins at a month whose predecessor is not part of it.
    if (!set.has(month) || set.has(addMonths(month, -1))) continue;
    let last = month;
    while (set.has(addMonths(last, 1))) last = addMonths(last, 1);
    runs.push([month, last]);
  }
  return runs;
}

/** The months that are left over, e.g. the season for the months a dish rests in. */
export function otherMonths(months: readonly number[]): number[] {
  return Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => !months.includes(month));
}
