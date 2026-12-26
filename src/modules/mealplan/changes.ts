import type { MealPlanDay, MealPlanEntry, MealPlanRecipe, WithId } from '../../../schema';
import { addDays, daysBetween, monthOf } from './dates';
import { restAround } from './rotation';
import {
  isQuick,
  isSuggestion,
  leftoversOf,
  openDays,
  openSuggestions,
  rankDishes,
  servingsNeeded,
  standingOf,
  suggest,
  type PlanState,
} from './suggest';

/**
 * What an action in the plan changes, as a list of changes. Computing them is pure, `applyChanges` in
 * `api.ts` writes them and returns how to take them back.
 */

export type NewEntry = Omit<MealPlanEntry, 'createdAt' | 'createdBy'>;
/** `null` removes the field. */
export type EntryFields = { [K in 'date' | 'recipeId' | 'title' | 'suggested' | 'shoppedAt' | 'servings']?: MealPlanEntry[K] | null };

export type PlanChange =
  | { type: 'add'; id: string; entry: NewEntry }
  | { type: 'remove'; entry: WithId<MealPlanEntry> }
  | { type: 'update'; entry: WithId<MealPlanEntry>; fields: EntryFields }
  | { type: 'day'; date: string; before?: MealPlanDay; after: MealPlanDay }
  | { type: 'facts'; recipeId: string; before?: MealPlanRecipe; after: MealPlanRecipe }
  /** Takes the open shopping list entries of a plan entry off the list. */
  | { type: 'unshop'; entryId: string };

type Entry = WithId<MealPlanEntry>;

/** The state after `changes`, to compute further changes on top of them. */
export function withChanges(state: PlanState, changes: readonly PlanChange[]): PlanState {
  let entries = state.entries;
  const days = new Map(state.days);
  const facts = new Map(state.facts);
  for (const change of changes) {
    if (change.type === 'add') {
      entries = [...entries, { ...change.entry, id: change.id, createdAt: { toMillis: () => 0 }, createdBy: '' }];
    } else if (change.type === 'remove') {
      entries = entries.filter((entry) => entry.id !== change.entry.id);
    } else if (change.type === 'update') {
      entries = entries.map((entry) => {
        if (entry.id !== change.entry.id) return entry;
        const updated: Record<string, unknown> = { ...entry };
        for (const [key, value] of Object.entries(change.fields)) {
          if (value === null) delete updated[key];
          else updated[key] = value;
        }
        return updated as Entry;
      });
    } else if (change.type === 'day') {
      days.set(change.date, change.after);
    } else if (change.type === 'facts') {
      facts.set(change.recipeId, change.after);
    }
  }
  return { ...state, entries, days, facts };
}

/** Its amounts on the shopping list no longer fit: they come off, and the dish can be added again. */
function reset(entry: Entry): PlanChange[] {
  if (!entry.shoppedAt) return [];
  return [
    { type: 'unshop', entryId: entry.id },
    { type: 'update', entry, fields: { shoppedAt: null, servings: null } },
  ];
}

/** Removes a dish with its leftovers and its shopping list entries. For leftovers: the dish is cooked for one day less. */
export function removeEntry(state: PlanState, entry: Entry): PlanChange[] {
  const changes: PlanChange[] = [{ type: 'remove', entry }];
  if (entry.leftoverOf) {
    const source = state.entries.find((other) => other.id === entry.leftoverOf);
    if (source) changes.push(...reset(source));
    return changes;
  }
  if (entry.shoppedAt) changes.push({ type: 'unshop', entryId: entry.id });
  leftoversOf(state, entry.id).forEach((leftover) => changes.push({ type: 'remove', entry: leftover }));
  return changes;
}

export function addDish(date: string, dish: { recipeId: string } | { title: string }, id: string): PlanChange[] {
  return [{ type: 'add', id, entry: { date, ...dish } }];
}

/** Puts another dish in the place of an entry. Leftovers of the old dish go with it. */
export function replaceDish(
  state: PlanState,
  entry: Entry,
  dish: { recipeId: string; suggested?: boolean } | { title: string },
): PlanChange[] {
  const fields: EntryFields =
    'recipeId' in dish
      ? { recipeId: dish.recipeId, title: null, suggested: dish.suggested ? true : null }
      : { title: dish.title, recipeId: null, suggested: null };
  return [
    { type: 'update', entry, fields: { ...fields, shoppedAt: null, servings: null } },
    ...(entry.shoppedAt ? [{ type: 'unshop' as const, entryId: entry.id }] : []),
    ...leftoversOf(state, entry.id).map((leftover) => ({ type: 'remove' as const, entry: leftover })),
  ];
}

/** The one dish that is cooked on `date`, if it is exactly one: the dish another one trades places with. */
export function dishOn(state: PlanState, date: string): Entry | undefined {
  const cooked = state.entries.filter((entry) => entry.date === date && !entry.leftoverOf);
  return cooked.length === 1 ? cooked[0] : undefined;
}

/**
 * Moves a dish to another day. Its leftovers keep their distance. If that day has one dish, the two trade
 * places. Moving a suggestion keeps it. A dish is cooked for the people of its new day, so what was shopped
 * for it may no longer fit.
 */
export function moveEntry(state: PlanState, entry: Entry, date: string): PlanChange[] {
  if (date === entry.date) return [];
  const other = dishOn(state, date);
  const moves: [Entry, string][] = other ? [[entry, date], [other, entry.date]] : [[entry, date]];
  const changes: PlanChange[] = moves.flatMap(([dish, to]) => {
    const days = daysBetween(dish.date, to);
    return [dish, ...leftoversOf(state, dish.id)].map((part) => ({
      type: 'update' as const,
      entry: part,
      fields: { date: addDays(part.date, days), ...(dish === entry && part.suggested ? { suggested: null } : {}) },
    }));
  });
  const after = withChanges(state, changes);
  const moved = (now: PlanState, dish: Entry) => now.entries.find((candidate) => candidate.id === dish.id) ?? dish;
  for (const [dish] of moves) {
    if (dish.shoppedAt && dish.servings !== undefined && servingsNeeded(after, moved(after, dish)) !== dish.servings) {
      changes.push(...reset(dish));
    }
  }
  return changes;
}

/** "Keep": the suggestions from today on are planned dishes from now on. */
export function keepSuggestions(state: PlanState): PlanChange[] {
  return openSuggestions(state).map((entry) => ({ type: 'update', entry, fields: { suggested: null } }));
}

/** "Discard": takes the suggestions from today on out of the plan again. */
export function discardSuggestions(state: PlanState): PlanChange[] {
  const open = openSuggestions(state);
  const ids = new Set(open.map((entry) => entry.id));
  const removed = new Set<string>();
  const changes: PlanChange[] = [];
  for (const entry of open) {
    // Leftovers go with their dish.
    if (entry.leftoverOf && ids.has(entry.leftoverOf)) continue;
    for (const change of removeEntry(state, entry)) {
      if (change.type === 'remove' && removed.has(change.entry.id)) continue;
      if (change.type === 'remove') removed.add(change.entry.id);
      changes.push(change);
    }
  }
  return changes;
}

/**
 * Another dish in the place of a suggestion: the next one in the order the plan suggests dishes for that
 * day, beginning again after the last. A day that ate its leftovers gets a suggestion of its own.
 * Empty if no other dish fits.
 */
export function nextSuggestion(state: PlanState, entry: Entry, newId: () => string): PlanChange[] {
  // Ranked as if this dish was not planned, so that its own day does not stand in the way.
  const without = withChanges(state, [{ type: 'remove', entry }]);
  const ranked = rankDishes(without, entry.date).map(({ dish }) => dish.id);
  const next = ranked[(ranked.indexOf(entry.recipeId ?? '') + 1) % ranked.length];
  if (next === undefined || next === entry.recipeId) return [];
  const freed = leftoversOf(state, entry.id)
    .filter(isSuggestion)
    .map((leftover) => leftover.date)
    .sort();
  const changes = replaceDish(state, entry, { recipeId: next, suggested: true });
  // Not the dish that was just sent away.
  return [...changes, ...fill(withChanges(state, changes), freed, newId, entry.recipeId ? [entry.recipeId] : [])];
}

/**
 * "Also for the next day": the dish is cooked double and the next day shows its leftovers. This is
 * also how the plan learns that a dish keeps. A suggestion on the next day makes room.
 */
export function cookForNextDay(state: PlanState, entry: Entry, id: string): PlanChange[] {
  const next = addDays(entry.date, 1);
  const changes: PlanChange[] = [{ type: 'add', id, entry: { date: next, leftoverOf: entry.id } }, ...reset(entry)];
  // Deciding how long a suggestion lasts keeps it.
  if (entry.suggested) changes.push({ type: 'update', entry, fields: { suggested: null } });
  state.entries
    .filter((other) => other.date === next && isSuggestion(other) && !other.leftoverOf)
    .forEach((other) => changes.push(...removeEntry(state, other)));
  const before = entry.recipeId ? state.facts.get(entry.recipeId) : undefined;
  if (entry.recipeId && !before?.keeps) {
    changes.push({ type: 'facts', recipeId: entry.recipeId, before, after: { ...before, keeps: true } });
  }
  return changes;
}

export function cookForOneDay(state: PlanState, entry: Entry): PlanChange[] {
  return [...leftoversOf(state, entry.id).map((leftover) => ({ type: 'remove' as const, entry: leftover })), ...reset(entry)];
}

/** Fills the open days among `dates` with suggestions. `exclude`: recipes that are not to be chosen. */
export function fill(state: PlanState, dates: readonly string[], newId: () => string, exclude: readonly string[] = []): PlanChange[] {
  const changes: PlanChange[] = [];
  const added = new Map<string, string>();
  for (const step of suggest(state, openDays(state, dates), exclude)) {
    const id = newId();
    if (step.kind === 'dish') {
      added.set(step.date, id);
      changes.push({ type: 'add', id, entry: { date: step.date, recipeId: step.recipeId, suggested: true } });
      continue;
    }
    const leftoverOf = 'entryId' in step.of ? step.of.entryId : added.get(step.of.date);
    if (leftoverOf) changes.push({ type: 'add', id, entry: { date: step.date, leftoverOf, suggested: true } });
  }
  return changes;
}

/** How many days `changes` put something on. */
export function daysFilled(changes: readonly PlanChange[]): number {
  return new Set(changes.flatMap((change) => (change.type === 'add' ? [change.entry.date] : []))).size;
}

/** `null` takes a setting back. */
export type DayPatch = { [K in keyof MealPlanDay]?: MealPlanDay[K] | null };

function patched(day: MealPlanDay | undefined, patch: DayPatch): MealPlanDay {
  const result: Record<string, unknown> = { ...day };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === false) delete result[key];
    else result[key] = value;
  }
  return result as MealPlanDay;
}

/**
 * Changes what is different about some days. Suggestions that no longer fit are replaced, dishes
 * someone chose stay. If the number of people changes, what was shopped for no longer fits.
 */
export function changeDays(state: PlanState, dates: readonly string[], patch: DayPatch, newId: () => string): PlanChange[] {
  const changes: PlanChange[] = dates.map((date) => {
    const before = state.days.get(date);
    return { type: 'day', date, before, after: patched(before, patch) };
  });
  const after = withChanges(state, changes);
  const on = (date: string) => state.entries.filter((entry) => entry.date === date);
  const upcoming = dates.filter((date) => date >= state.today);

  const resized = dates.filter((date) => state.days.get(date)?.people !== after.days.get(date)?.people);
  if (resized.length > 0) {
    const affected = new Set<Entry>();
    for (const entry of resized.flatMap(on)) {
      const cooked = entry.leftoverOf ? state.entries.find((other) => other.id === entry.leftoverOf) : entry;
      if (cooked?.shoppedAt) affected.add(cooked);
    }
    affected.forEach((entry) => changes.push(...reset(entry)));
  }

  const outdated = upcoming.flatMap((date) => {
    const day = after.days.get(date);
    return on(date).filter((entry) => {
      // Leftovers were only suggested if the dish they belong to was not shopped for either.
      const source = entry.leftoverOf ? state.entries.find((other) => other.id === entry.leftoverOf) : undefined;
      if (!isSuggestion(entry) || source?.shoppedAt) return false;
      if (day?.noMeal) return true;
      const dish = state.dishes.find((candidate) => candidate.id === entry.recipeId);
      return day?.littleTime === true && patch.littleTime === true && dish !== undefined && !isQuick(dish);
    });
  });
  if (outdated.length === 0) return changes;

  // A dish goes together with its leftovers, wherever they are.
  const removed = new Map<string, Entry>();
  for (const entry of outdated) [entry, ...leftoversOf(state, entry.id)].forEach((gone) => removed.set(gone.id, gone));
  removed.forEach((entry) => changes.push({ type: 'remove', entry }));
  const refill = [...new Set([...removed.values()].map((entry) => entry.date))].sort();
  changes.push(...fill(withChanges(state, changes), refill, newId));
  return changes;
}

/**
 * A dish that is not right for now: replaced by the next one that fits, or removed if there is none.
 * `never`: it is not suggested again at all. Otherwise it rests around this time of the year.
 */
export function setAside(state: PlanState, entry: Entry, never: boolean): PlanChange[] {
  const recipeId = entry.recipeId;
  if (!recipeId) return [];
  const before = state.facts.get(recipeId);
  const restMonths = restAround(monthOf(entry.date), standingOf(state, recipeId, entry.date, entry.id).season?.restMonths);
  const facts: PlanChange = { type: 'facts', recipeId, before, after: never ? { ...before, never: true } : { ...before, restMonths } };
  const without = withChanges(state, [facts, { type: 'remove', entry }]);
  const [next] = rankDishes(without, entry.date, { exclude: new Set([recipeId]) });
  return [facts, ...(next ? replaceDish(state, entry, { recipeId: next.dish.id, suggested: true }) : removeEntry(state, entry))];
}
