import type { MealPlanDay, MealPlanEntry, WithId } from '../../../schema';
import { addDays, daysBetween, daysFrom } from './dates';
import type { PlanState } from './suggest';

/** What the Plan tab shows: the days from today on, as the plan is a list of days and not a calendar. */

/** The plan covers this many days, beginning with today. */
export const PLAN_DAYS = 7;
/** How far back "earlier days" go. */
const EARLIER_DAYS = 28;

/** How far ahead a day can be picked, for "Plan until", moving a dish and "Until": four weeks. */
export const PICK_DAYS = 28;

/** The days of the plan, beginning with today. `days`: other than the usual week, after "Plan until". */
export function planWindow(today: string, days = PLAN_DAYS): string[] {
  return daysFrom(today, days);
}

/**
 * How many days the plan shows. `until`: the last day someone chose with "Plan until", as this device
 * remembers it. Once that day has passed, or if it is out of reach, the plan is a week again.
 */
export function planLength(today: string, until: string | null | undefined): number {
  if (!until || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return PLAN_DAYS;
  const days = daysBetween(today, until) + 1;
  return days >= 1 && days <= PICK_DAYS ? days : PLAN_DAYS;
}

export interface DayGroup {
  first: string;
  /** Later than `first` for days in a row on which nothing is cooked: they share a heading. */
  last: string;
  day?: MealPlanDay;
  entries: WithId<MealPlanEntry>[];
  /** Before today. Such days are only shown if something was planned on them. */
  past: boolean;
}

function byCreation(a: WithId<MealPlanEntry>, b: WithId<MealPlanEntry>): number {
  return a.createdAt.toMillis() - b.createdAt.toMillis() || a.id.localeCompare(b.id);
}

/**
 * The days to show, in order: with `earlier` the past days that have entries, then the days of the
 * plan, then later days that already have entries (e.g. a dish that was moved past the end).
 */
export function dayGroups(state: PlanState, earlier = false, days = PLAN_DAYS): DayGroup[] {
  const window = planWindow(state.today, days);
  const end = window[window.length - 1];
  const since = addDays(state.today, -EARLIER_DAYS);
  const byDay = new Map<string, WithId<MealPlanEntry>[]>();
  for (const entry of state.entries) byDay.set(entry.date, [...(byDay.get(entry.date) ?? []), entry]);
  const outside = [...byDay.keys()].filter((date) => (date < state.today ? earlier && date >= since : date > end)).sort();
  const dates = [...outside.filter((date) => date < state.today), ...window, ...outside.filter((date) => date > end)];

  const groups: DayGroup[] = [];
  for (const date of dates) {
    const day = state.days.get(date);
    const entries = [...(byDay.get(date) ?? [])].sort(byCreation);
    const past = date < state.today;
    const previous = groups[groups.length - 1];
    const idle = (group: { day?: MealPlanDay; entries: unknown[]; past: boolean }) =>
      group.day?.noMeal === true && group.entries.length === 0 && !group.past;
    if (previous && idle(previous) && idle({ day, entries, past }) && addDays(previous.last, 1) === date) {
      previous.last = date;
      continue;
    }
    groups.push({ first: date, last: date, day, entries, past });
  }
  return groups;
}

export function hasEarlierDays(state: PlanState): boolean {
  const since = addDays(state.today, -EARLIER_DAYS);
  return state.entries.some((entry) => entry.date < state.today && entry.date >= since);
}

/**
 * Dishes from today on that are not on the shopping list yet, in the order they are cooked. Not what is
 * still a suggestion: that is kept or discarded first.
 */
export function dishesToShop(state: PlanState): WithId<MealPlanEntry>[] {
  const known = new Set(state.dishes.map((dish) => dish.id));
  return state.entries
    .filter((entry) => entry.date >= state.today && entry.recipeId && known.has(entry.recipeId) && !entry.shoppedAt && !entry.suggested)
    .sort((a, b) => a.date.localeCompare(b.date) || byCreation(a, b));
}
