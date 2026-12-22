import {
  Timestamp,
  deleteField,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { ShoppingItem, type ShoppingSource, type Unit, type WithId } from '../../../schema';
import { db, fireAndForget } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';

/**
 * Public interface of the shopping list. Other modules never write to `shoppingItems` directly, they
 * only use the functions in this file.
 *
 * All writes are batches without await: they work offline and sync once the connection is back.
 * No transactions (they do not work offline).
 */

const itemsCollection = (householdId: string) => householdCollection(householdId, 'shoppingItems');

/** `confirmed`: see `useQuery`. */
export function useShoppingItems(householdId: string, confirmed = false) {
  return useQuery(`shoppingItems:${householdId}`, () => itemsCollection(householdId), ShoppingItem, confirmed);
}

export interface NewShoppingItem {
  ingredientId: string;
  /** In the base unit (g, ml). */
  amount?: number;
  unit?: Unit;
}

/** One entry per source. Entries are only combined for display. */
export function addShoppingItems(
  householdId: string,
  items: NewShoppingItem[],
  source: ShoppingSource,
  createdBy: string,
): void {
  const batch = writeBatch(db);
  const createdAt = Timestamp.now();
  for (const item of items) {
    const entry: ShoppingItem = { ...item, source, createdAt, createdBy, checkedAt: null };
    batch.set(doc(itemsCollection(householdId)), entry);
  }
  fireAndForget(batch.commit());
}

/** Removes all entries of a meal plan entry. Manual entries are not touched. */
export async function removeShoppingItemsBySource(householdId: string, mealPlanEntryId: string): Promise<void> {
  // Offline, getDocs falls back to the local cache.
  const snapshot = await getDocs(
    query(itemsCollection(householdId), where('source.mealPlanEntryId', '==', mealPlanEntryId)),
  );
  const batch = writeBatch(db);
  snapshot.docs.forEach((d) => batch.delete(d.ref));
  fireAndForget(batch.commit());
}

/** Checks (or unchecks) all given entries, e.g. a whole group. */
export function setChecked(householdId: string, items: WithId<ShoppingItem>[], checked: boolean, personId: string): void {
  const batch = writeBatch(db);
  const now = Timestamp.now();
  for (const item of items) {
    batch.update(
      doc(itemsCollection(householdId), item.id),
      checked ? { checkedAt: now, checkedBy: personId } : { checkedAt: null },
    );
  }
  fireAndForget(batch.commit());
}

/** Changes the amount of an entry; without `amount` it is removed ("bread" without an amount is valid). */
export function setShoppingItemAmount(householdId: string, itemId: string, amount?: number, unit?: Unit): void {
  fireAndForget(
    updateDoc(
      doc(itemsCollection(householdId), itemId),
      amount === undefined ? { amount: deleteField(), unit: deleteField() } : { amount, unit: unit ?? 'stk' },
    ),
  );
}

export function deleteShoppingItems(householdId: string, items: WithId<ShoppingItem>[]): void {
  const batch = writeBatch(db);
  items.forEach((item) => batch.delete(doc(itemsCollection(householdId), item.id)));
  fireAndForget(batch.commit());
}

/** When merging catalog items: moves entries to the remaining item. */
export function reassignIngredient(householdId: string, items: WithId<ShoppingItem>[], from: string, to: string): void {
  const batch = writeBatch(db);
  items
    .filter((item) => item.ingredientId === from)
    .forEach((item) => batch.update(doc(itemsCollection(householdId), item.id), { ingredientId: to }));
  fireAndForget(batch.commit());
}
