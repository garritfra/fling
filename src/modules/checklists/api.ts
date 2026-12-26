import { Timestamp, doc, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { Checklist, ChecklistItem, type WithId } from '../../../schema';
import { fireAndForget, writeAll } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';
import type { Undo } from '../../lib/undo';

/**
 * Lists that are not for shopping. They share nothing with the shopping list but how they look.
 * As everywhere: writes are not awaited, they take effect in the local cache immediately.
 */

const checklistsCollection = (householdId: string) => householdCollection(householdId, 'checklists');
const itemsCollection = (householdId: string) => householdCollection(householdId, 'checklistItems');

export function useChecklists(householdId: string) {
  return useQuery(`checklists:${householdId}`, () => checklistsCollection(householdId), Checklist);
}

/** The entries of all lists. Always `confirmed`, see `useShoppingItems`. */
export function useChecklistItems(householdId: string) {
  return useQuery(`checklistItems:${householdId}`, () => itemsCollection(householdId), ChecklistItem, true);
}

/** Creates a list and returns its id immediately. */
export function createChecklist(householdId: string, name: string): string {
  const ref = doc(checklistsCollection(householdId));
  const checklist: Checklist = { name: name.trim(), createdAt: Timestamp.now() };
  fireAndForget(setDoc(ref, checklist));
  return ref.id;
}

export function renameChecklist(householdId: string, checklistId: string, name: string): void {
  fireAndForget(updateDoc(doc(checklistsCollection(householdId), checklistId), { name: name.trim() }));
}

/** Deletes the list with its entries (`items`). */
export function deleteChecklist(householdId: string, checklist: WithId<Checklist>, items: WithId<ChecklistItem>[]): Undo {
  const { id, ...data } = checklist;
  const ref = doc(checklistsCollection(householdId), id);
  const restoreItems = deleteChecklistItems(householdId, items);
  writeAll([(batch) => void batch.delete(ref)]);
  return () => {
    writeAll([(batch) => void batch.set(ref, data)]);
    restoreItems();
  };
}

export function addChecklistItem(householdId: string, checklistId: string, text: string, createdBy: string): void {
  const item: ChecklistItem = { checklistId, text, createdAt: Timestamp.now(), createdBy, checkedAt: null };
  fireAndForget(setDoc(doc(itemsCollection(householdId)), item));
}

export function setChecklistItemText(householdId: string, itemId: string, text: string): void {
  fireAndForget(updateDoc(doc(itemsCollection(householdId), itemId), { text }));
}

export function setItemsChecked(householdId: string, items: WithId<ChecklistItem>[], checked: boolean, personId: string): void {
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

export function deleteChecklistItems(householdId: string, items: WithId<ChecklistItem>[]): Undo {
  const col = itemsCollection(householdId);
  writeAll(items.map((item) => (batch) => void batch.delete(doc(col, item.id))));
  return () =>
    writeAll(
      items.map(({ id, ...item }) => (batch) => {
        batch.set(doc(col, id), { ...item, restored: true });
      }),
    );
}
