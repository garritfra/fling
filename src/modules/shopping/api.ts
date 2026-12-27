import { Timestamp, deleteField, doc, updateDoc, writeBatch } from '@react-native-firebase/firestore';
import { ShoppingItem, type ShoppingSource, type Unit, type WithId } from '../../../schema';
import { db, fireAndForget, writeAll } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';
import type { Undo } from '../../lib/undo';

/**
 * Public interface of the shopping list. Other modules never write to `shoppingItems` directly, they
 * only use the functions in this file.
 *
 * All writes are batches without await: they work offline and sync once the connection is back.
 * No transactions (they do not work offline).
 */

const itemsCollection = (householdId: string) => householdCollection(householdId, 'shoppingItems');

/** Always `confirmed` (see `useQuery`): the shopping list needs it, and a second variant would be a second listener. */
export function useShoppingItems(householdId: string) {
  return useQuery(`shoppingItems:${householdId}`, () => itemsCollection(householdId), ShoppingItem, true);
}

export interface NewShoppingItem {
  /** Only if the entry already has an ID, see `src/widget/actions.ts`. */
  id?: string;
  ingredientId: string;
  /** In the base unit (g, ml). */
  amount?: number;
  unit?: Unit;
  note?: string;
  /** Only if it is done already, because it comes from another list. */
  checkedAt?: ShoppingItem['checkedAt'];
  checkedBy?: string;
}

/** One entry per source. Entries are only combined for display. */
export function addShoppingItems(
  householdId: string,
  items: NewShoppingItem[],
  source: ShoppingSource,
  createdBy: string,
): Undo {
  const batch = writeBatch(db);
  const createdAt = Timestamp.now();
  const refs = items.map(({ id, checkedAt = null, ...item }) => {
    const entry: ShoppingItem = { ...item, source, createdAt, createdBy, checkedAt };
    const ref = id ? doc(itemsCollection(householdId), id) : doc(itemsCollection(householdId));
    batch.set(ref, entry);
    return ref;
  });
  fireAndForget(batch.commit());
  return () => writeAll(refs.map((ref) => (undoing) => void undoing.delete(ref)));
}

/** Checks (or unchecks) all given entries, e.g. a whole group. */
export function setChecked(householdId: string, items: WithId<ShoppingItem>[], checked: boolean, personId: string): void {
  const now = Timestamp.now();
  writeAll(
    items.map((item) => (batch) => {
      batch.update(
        doc(itemsCollection(householdId), item.id),
        checked ? { checkedAt: now, checkedBy: personId } : { checkedAt: null },
      );
    }),
  );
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

/** Empty text removes the note. */
export function setShoppingItemNote(householdId: string, itemId: string, note: string): void {
  fireAndForget(updateDoc(doc(itemsCollection(householdId), itemId), { note: note || deleteField() }));
}

export function deleteShoppingItems(householdId: string, items: WithId<ShoppingItem>[]): Undo {
  const col = itemsCollection(householdId);
  writeAll(items.map((item) => (batch) => void batch.delete(doc(col, item.id))));
  return () =>
    writeAll(
      items.map(({ id, ...entry }) => (batch) => {
        batch.set(doc(col, id), { ...entry, restored: true });
      }),
    );
}

/** Moves entries to another item, e.g. when merging items or when an entry was added for the wrong one. */
export function reassignShoppingItems(householdId: string, items: WithId<ShoppingItem>[], ingredientId: string): Undo {
  const col = itemsCollection(householdId);
  writeAll(items.map((item) => (batch) => void batch.update(doc(col, item.id), { ingredientId })));
  // One by one: an entry that someone has deleted in the meantime must not stop the others.
  return () => items.forEach((item) => fireAndForget(updateDoc(doc(col, item.id), { ingredientId: item.ingredientId })));
}
