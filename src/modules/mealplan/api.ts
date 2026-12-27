import { Timestamp, deleteField, doc } from '@react-native-firebase/firestore';
import { useMemo } from 'react';
import { MealPlanDay, MealPlanEntry, MealPlanRecipe, type ShoppingItem, type WithId } from '../../../schema';
import { writeAll, type Batch } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useNow } from '../../core/useNow';
import { useQuery } from '../../core/useQuery';
import { combineUndo, type Undo } from '../../lib/undo';
import { useRecipes } from '../recipes/api';
import { deleteShoppingItems } from '../shopping/api';
import type { EntryFields, PlanChange } from './changes';
import { dayOf } from './dates';
import { dishOf, planEntries, type PlanState } from './suggest';

/**
 * Data of the meal plan. As everywhere: writes without await, they reach the local cache immediately
 * and sync once the connection is back.
 */

const entriesCollection = (householdId: string) => householdCollection(householdId, 'mealPlanEntries');
const daysCollection = (householdId: string) => householdCollection(householdId, 'mealPlanDays');
const factsCollection = (householdId: string) => householdCollection(householdId, 'mealPlanRecipes');

export function useMealPlanEntries(householdId: string) {
  return useQuery(`mealPlanEntries:${householdId}`, () => entriesCollection(householdId), MealPlanEntry);
}

export function useMealPlanDays(householdId: string) {
  return useQuery(`mealPlanDays:${householdId}`, () => daysCollection(householdId), MealPlanDay);
}

export function useMealPlanRecipes(householdId: string) {
  return useQuery(`mealPlanRecipes:${householdId}`, () => factsCollection(householdId), MealPlanRecipe);
}

/** Everything the plan is computed from, `undefined` while it loads. `householdSize`: who lives in the household. */
export function usePlanState(householdId: string, householdSize: number): PlanState | undefined {
  const entries = useMealPlanEntries(householdId);
  const days = useMealPlanDays(householdId);
  const facts = useMealPlanRecipes(householdId);
  const recipes = useRecipes(householdId);
  // The plan moves on at midnight, also while it is open.
  const today = dayOf(useNow(60_000));
  const loaded = entries.loaded && days.loaded && facts.loaded && recipes.loaded;
  return useMemo(
    () =>
      loaded
        ? {
            today,
            dishes: recipes.data.map(dishOf),
            entries: planEntries(entries.data, today),
            days: new Map(days.data.map(({ id, ...day }) => [id, day])),
            facts: new Map(facts.data.map(({ id, ...fact }) => [id, fact])),
            householdSize: Math.max(1, householdSize),
          }
        : undefined,
    [loaded, today, recipes.data, entries.data, days.data, facts.data, householdSize],
  );
}

/** An ID for an entry that is about to be added, so that leftovers can refer to it in the same step. */
export function newEntryId(householdId: string): string {
  return doc(entriesCollection(householdId)).id;
}

function withoutNull(fields: EntryFields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value === null ? deleteField() : value]));
}

/** What the fields were before, to put them back. */
function previous(entry: WithId<MealPlanEntry>, fields: EntryFields) {
  const before = entry as Record<string, unknown>;
  return Object.fromEntries(Object.keys(fields).map((key) => [key, before[key] ?? deleteField()]));
}

const isEmpty = (data: object) => Object.keys(data).length === 0;

/**
 * Writes the changes of one action and returns how to take all of them back. `shoppingItems`: what
 * is on the list, to take the entries of a dish off it again.
 */
export function applyChanges(
  householdId: string,
  changes: readonly PlanChange[],
  personId: string,
  shoppingItems: readonly WithId<ShoppingItem>[],
): Undo {
  const entries = entriesCollection(householdId);
  const createdAt = Timestamp.now();
  const forward: ((batch: Batch) => void)[] = [];
  const back: ((batch: Batch) => void)[] = [];
  const removed = new Set(changes.flatMap((change) => (change.type === 'remove' ? [change.entry.id] : [])));
  const unshopped = new Set<string>();

  /** A document that only holds what was set: without anything, it does not exist. */
  const settings = (ref: ReturnType<typeof doc>, before: object | undefined, after: object) => {
    forward.push((batch) => void (isEmpty(after) ? batch.delete(ref) : batch.set(ref, after)));
    back.push((batch) => void (before && !isEmpty(before) ? batch.set(ref, before) : batch.delete(ref)));
  };

  for (const change of changes) {
    if (change.type === 'add') {
      const ref = doc(entries, change.id);
      const entry: MealPlanEntry = { ...change.entry, createdAt, createdBy: personId };
      forward.push((batch) => void batch.set(ref, entry));
      back.push((batch) => void batch.delete(ref));
    } else if (change.type === 'remove') {
      const { id, ...entry } = change.entry;
      const ref = doc(entries, id);
      forward.push((batch) => void batch.delete(ref));
      back.push((batch) => void batch.set(ref, entry));
    } else if (change.type === 'update') {
      // What is removed in the same step needs no update, and undo brings it back as it was.
      if (removed.has(change.entry.id)) continue;
      const ref = doc(entries, change.entry.id);
      forward.push((batch) => void batch.update(ref, withoutNull(change.fields)));
      back.push((batch) => void batch.update(ref, previous(change.entry, change.fields)));
    } else if (change.type === 'day') {
      settings(doc(daysCollection(householdId), change.date), change.before, change.after);
    } else if (change.type === 'facts') {
      settings(doc(factsCollection(householdId), change.recipeId), change.before, change.after);
    } else {
      unshopped.add(change.entryId);
    }
  }

  writeAll(forward);
  // What is checked off was bought. It stays, as with everything else on the list.
  const offList = shoppingItems.filter(
    ({ source, checkedAt }) => source.type === 'mealPlan' && unshopped.has(source.mealPlanEntryId) && !checkedAt,
  );
  const undoShopping = offList.length > 0 ? deleteShoppingItems(householdId, offList) : () => {};
  return combineUndo(() => writeAll(back), undoShopping);
}

/** After the review step: these dishes are on the shopping list, for this many servings. */
export function markShopped(householdId: string, shopped: { entryId: string; servings: number }[]): void {
  const shoppedAt = Timestamp.now();
  writeAll(
    shopped.map(({ entryId, servings }) => (batch) => {
      batch.update(doc(entriesCollection(householdId), entryId), { shoppedAt, servings });
    }),
  );
}
