import type { MealPlanDay, MealPlanEntry, MealPlanRecipe, Recipe, WithId } from '../../../schema';
import { parseDuration } from '../recipes/duration';
import { addDays, daysBetween, monthOf } from './dates';
import { QUICK_MINUTES, isResting, rhythmOf, seasonOf, type Rhythm, type Season } from './rotation';

/**
 * Choosing dishes for the plan: filtering and ranking the household's own recipes by when they were
 * cooked. The same plan always gives the same suggestions. Everything here is pure, see `api.ts` for the data.
 */

/** What the plan needs to know about a recipe. */
export interface Dish {
  id: string;
  name: string;
  /** Total time, if the recipe states one. */
  minutes?: number;
  createdAt: number;
}

export function dishOf(recipe: WithId<Recipe>): Dish {
  return { id: recipe.id, name: recipe.name, minutes: parseDuration(recipe.totalTime), createdAt: recipe.createdAt.toMillis() };
}

/** Everything the plan is computed from. */
export interface PlanState {
  /** 'YYYY-MM-DD' */
  today: string;
  dishes: Dish[];
  /** All entries, also those of past days: they are the cooking history. */
  entries: WithId<MealPlanEntry>[];
  days: ReadonlyMap<string, MealPlanDay>;
  facts: ReadonlyMap<string, MealPlanRecipe>;
  /** How many eat on a day nothing else is set for. */
  householdSize: number;
}

/** A dish Fling proposed that nobody has kept or shopped for yet: open to change, by people and by the plan. */
export function isSuggestion(entry: WithId<MealPlanEntry>): boolean {
  return entry.suggested === true && !entry.shoppedAt;
}

/**
 * The entries the plan works with. A suggestion that nobody kept is gone once its day has passed, together
 * with its leftovers: it never counts as cooked.
 */
export function planEntries(entries: readonly WithId<MealPlanEntry>[], today: string): WithId<MealPlanEntry>[] {
  const gone = new Set(entries.filter((entry) => isSuggestion(entry) && entry.date < today).map((entry) => entry.id));
  return entries.filter((entry) => !gone.has(entry.id) && !(entry.leftoverOf && gone.has(entry.leftoverOf)));
}

/** The suggestions from today on that are still open, in the order of their days. */
export function openSuggestions(state: PlanState): WithId<MealPlanEntry>[] {
  return state.entries
    .filter((entry) => entry.date >= state.today && isSuggestion(entry))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function peopleOn(state: PlanState, date: string): number {
  return state.days.get(date)?.people ?? state.householdSize;
}

export function leftoversOf(state: PlanState, entryId: string): WithId<MealPlanEntry>[] {
  return state.entries.filter((entry) => entry.leftoverOf === entryId);
}

/** A dish is cooked for the people of its day and of the days that eat its leftovers. */
export function servingsOf(state: PlanState, entry: WithId<MealPlanEntry>): number {
  if (entry.servings) return entry.servings;
  return leftoversOf(state, entry.id).reduce((sum, leftover) => sum + peopleOn(state, leftover.date), peopleOn(state, entry.date));
}

/** What a dish is cooked for where it stands now, whatever was shopped for. */
export function servingsNeeded(state: PlanState, entry: WithId<MealPlanEntry>): number {
  return servingsOf(state, { ...entry, servings: undefined });
}

/** The days a recipe is cooked on, in ascending order. Planned days count like past ones. */
export function cookedDays(state: PlanState, recipeId: string, except?: string): string[] {
  return state.entries
    .filter((entry) => entry.recipeId === recipeId && !entry.leftoverOf && entry.id !== except)
    .map((entry) => entry.date)
    .sort();
}

export function isQuick(dish: Dish): boolean {
  return dish.minutes !== undefined && dish.minutes <= QUICK_MINUTES;
}

export interface Standing {
  /** The last day before `date` it was cooked on. */
  last?: string;
  /** Days since then. */
  since?: number;
  rhythm: Rhythm;
  season?: Season;
  /** Its rhythm has passed, and it is not planned again too soon after. */
  due: boolean;
  /** It is planned on a day from today on that is closer than its rhythm. */
  planned: boolean;
  /** How far the rhythm has passed: 1 is due, 2 and more counts the same. */
  ratio: number;
  /** `date` is in a month the dish rests in. */
  resting: boolean;
}

/** How a recipe stands on `date`. `except` leaves out one entry, to look at it as if it was not planned yet. */
export function standingOf(state: PlanState, recipeId: string, date: string, except?: string): Standing {
  const cooked = cookedDays(state, recipeId, except);
  const facts = state.facts.get(recipeId);
  const rhythm = rhythmOf(cooked, date, facts);
  const season = seasonOf(cooked, date, facts);
  const last = cooked.filter((day) => day < date).at(-1);
  const since = last === undefined ? undefined : daysBetween(last, date);
  const tooClose = (day: string) => Math.abs(daysBetween(day, date)) < rhythm.days;
  const planned = cooked.some((day) => day >= state.today && tooClose(day));
  const next = cooked.find((day) => day >= date);
  return {
    last,
    since,
    rhythm,
    season,
    due: (since === undefined || since >= rhythm.days) && (next === undefined || !tooClose(next)),
    planned,
    // A recipe that was never cooked gets its turn between the dishes that are due and those long overdue.
    ratio: since === undefined ? 1.5 : Math.min(since / rhythm.days, 2),
    resting: isResting(monthOf(date), season),
  };
}

/** Even when nothing else is left, a dish does not come back sooner than this. The day stays open instead. */
const MIN_GAP_DAYS = 3;

export interface Ranked {
  dish: Dish;
  standing: Standing;
  /** Its rhythm has not passed yet. Only suggested when nothing else is left. */
  early: boolean;
}

/**
 * The dishes that fit `date`, best first: those that are due, longest overdue first. Then, as a way
 * out, those cooked recently. Dishes that are never to be suggested, rest at this time of year, do
 * not fit a day with little time or are planned close by are left out: the day rather stays open.
 */
export function rankDishes(
  state: PlanState,
  date: string,
  options: { exclude?: ReadonlySet<string>; preferKeeps?: boolean; littleTime?: boolean } = {},
): Ranked[] {
  const littleTime = options.littleTime ?? state.days.get(date)?.littleTime ?? false;
  const candidates = state.dishes
    .filter((dish) => !options.exclude?.has(dish.id) && !state.facts.get(dish.id)?.never && (!littleTime || isQuick(dish)))
    .map((dish) => ({ dish, standing: standingOf(state, dish.id, date) }))
    .filter(
      ({ standing }) =>
        !standing.planned && !standing.resting && (standing.since === undefined || standing.since >= MIN_GAP_DAYS),
    );
  const tier = ({ standing }: { standing: Standing }) => (standing.due ? 0 : 1);
  const keeps = ({ dish }: { dish: Dish }) => (options.preferKeeps && state.facts.get(dish.id)?.keeps ? 0 : 1);
  return candidates
    .sort(
      (a, b) =>
        tier(a) - tier(b) ||
        keeps(a) - keeps(b) ||
        b.standing.ratio - a.standing.ratio ||
        (b.standing.since ?? -1) - (a.standing.since ?? -1) ||
        a.dish.createdAt - b.dish.createdAt ||
        a.dish.name.localeCompare(b.dish.name) ||
        a.dish.id.localeCompare(b.dish.id),
    )
    .map((candidate) => ({ ...candidate, early: !candidate.standing.due }));
}

export type Step =
  | { kind: 'dish'; date: string; recipeId: string }
  /** Leftovers of an entry that exists, or of the dish this run puts on the day before. */
  | { kind: 'leftovers'; date: string; of: { entryId: string } | { date: string } };

/** The days of `dates` that can be filled: nothing is planned on them, and something is to be cooked. */
export function openDays(state: PlanState, dates: readonly string[]): string[] {
  const taken = new Set(state.entries.map((entry) => entry.date));
  return dates.filter((date) => !taken.has(date) && !state.days.get(date)?.noMeal);
}

/**
 * Fills `dates` (ascending, each of them open) in order, each dish once. A day with little time eats the
 * leftovers of the day before if that dish keeps. Days for which no recipe fits are left out.
 * `exclude`: recipes that are not to be chosen, e.g. one that was just replaced.
 */
export function suggest(state: PlanState, dates: readonly string[], exclude: readonly string[] = []): Step[] {
  const steps: Step[] = [];
  const chosen = new Map<string, string>();
  /** Entries and days of this run that already feed a second day. */
  const doubled = new Set<string>();
  const keeps = (recipeId: string | undefined) => recipeId !== undefined && state.facts.get(recipeId)?.keeps === true;
  const littleTime = (date: string) => state.days.get(date)?.littleTime ?? false;

  for (const date of dates) {
    const before = addDays(date, -1);
    if (littleTime(date) && before >= state.today) {
      if (keeps(chosen.get(before)) && !doubled.has(before)) {
        doubled.add(before);
        steps.push({ kind: 'leftovers', date, of: { date: before } });
        continue;
      }
      // Not if it is on the shopping list already: its amounts were for one day.
      const cooked = state.entries.filter((entry) => entry.date === before && entry.recipeId && !entry.leftoverOf);
      const source = cooked.length === 1 ? cooked[0] : undefined;
      if (source && keeps(source.recipeId) && !source.shoppedAt && leftoversOf(state, source.id).length === 0) {
        steps.push({ kind: 'leftovers', date, of: { entryId: source.id } });
        continue;
      }
    }
    const after = addDays(date, 1);
    const preferKeeps = littleTime(date) && littleTime(after) && dates.includes(after);
    const [best] = rankDishes(state, date, { exclude: new Set([...exclude, ...chosen.values()]), preferKeeps });
    if (!best) continue;
    chosen.set(date, best.dish.id);
    steps.push({ kind: 'dish', date, recipeId: best.dish.id });
  }
  return steps;
}

/** Why a dish is in the plan, in the order of what says the most. */
export type Reason =
  | { kind: 'new' }
  /** Cooked again before its rhythm has passed, because nothing else was left. */
  | { kind: 'early'; days: number }
  /** Its months have begun again. */
  | { kind: 'season' }
  | { kind: 'rhythm'; days: number }
  /** Not cooked for a long time: the month it was last cooked in. */
  | { kind: 'since'; month: number }
  | { kind: 'ago'; days: number };

/** From this many days on, the month says more than a number of weeks. */
const LONG_AGO_DAYS = 56;

function restedBetween(season: Season | undefined, from: string, to: string): boolean {
  if (!season || season.restMonths.length === 0) return false;
  // Month by month, a year at most.
  for (let day = addDays(from, 28), months = 0; day < to && months < 12; day = addDays(day, 28), months++) {
    if (season.restMonths.includes(monthOf(day))) return true;
  }
  return false;
}

/** Why `recipeId` would be suggested for `date`. `except`: the entry itself, if it is planned already. */
export function reasonFor(state: PlanState, recipeId: string, date: string, except?: string): Reason {
  const { last, since, rhythm, season } = standingOf(state, recipeId, date, except);
  if (last === undefined || since === undefined) return { kind: 'new' };
  if (since < rhythm.days) return { kind: 'early', days: since };
  if (restedBetween(season, last, date)) return { kind: 'season' };
  if (rhythm.source !== 'default') return { kind: 'rhythm', days: rhythm.days };
  if (since >= LONG_AGO_DAYS) return { kind: 'since', month: monthOf(last) };
  return { kind: 'ago', days: since };
}
