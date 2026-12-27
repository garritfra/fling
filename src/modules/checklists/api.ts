import { Timestamp, deleteField, doc, getDoc, query, setDoc, updateDoc, where } from '@react-native-firebase/firestore';
import { Checklist, ChecklistItem, type WithId } from '../../../schema';
import { fireAndForget, writeAll } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';
import type { Undo } from '../../lib/undo';
import { restoreListLink } from './shareApi';

/**
 * Lists that are not for shopping. They share nothing with the shopping list but how they look.
 * As everywhere: writes are not awaited, they take effect in the local cache immediately.
 */

const checklistsCollection = (householdId: string) => householdCollection(householdId, 'checklists');
const itemsCollection = (householdId: string) => householdCollection(householdId, 'checklistItems');

/** `undefined` for guests of a list, who are in no household. */
export function useChecklists(householdId: string | undefined) {
  return useQuery(`checklists:${householdId}`, () => (householdId ? checklistsCollection(householdId) : null), Checklist, true);
}

/**
 * The entries of all lists. Always `confirmed`, see `useShoppingItems`. `sharedListId`: only those of one list, because
 * its guests may not read the others.
 */
export function useChecklistItems(householdId: string, sharedListId?: string) {
  const key = sharedListId ? `sharedListItems:${householdId}:${sharedListId}` : `checklistItems:${householdId}`;
  const items = () => itemsCollection(householdId);
  return useQuery(
    key,
    () => (sharedListId ? query(items(), where('checklistId', '==', sharedListId)) : items()),
    ChecklistItem,
    true,
  );
}

/** The household that has a list, for an address that leads to one that is not open. */
export async function findHousehold(householdIds: string[], checklistId: string): Promise<string | undefined> {
  const lists = await Promise.all(
    householdIds.map((householdId) => getDoc(doc(checklistsCollection(householdId), checklistId)).catch(() => undefined)),
  );
  return householdIds.find((_, index) => lists[index]?.exists());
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
    restoreListLink(householdId, checklist);
  };
}

/** `id`: only if the entry already has one, see `src/widget/actions.ts`. */
export function addChecklistItem(
  householdId: string,
  checklistId: string,
  text: string,
  createdBy: string,
  { id, dueOn }: { id?: string; dueOn?: string } = {},
): void {
  const item: ChecklistItem = {
    checklistId,
    text,
    ...(dueOn && { dueOn }),
    createdAt: Timestamp.now(),
    createdBy,
    checkedAt: null,
  };
  const col = itemsCollection(householdId);
  fireAndForget(setDoc(id ? doc(col, id) : doc(col), item));
}

export type NewChecklistItem = Pick<ChecklistItem, 'text' | 'note' | 'dueOn' | 'checkedAt' | 'checkedBy'>;

/** Several at once, e.g. from another list. They keep their order, and what is done stays done. */
export function addChecklistItems(householdId: string, checklistId: string, items: NewChecklistItem[], createdBy: string): Undo {
  const col = itemsCollection(householdId);
  const now = Timestamp.now().toMillis();
  const refs = items.map(() => doc(col));
  writeAll(
    items.map(({ checkedAt = null, ...item }, index) => (batch) => {
      // The latest entry is at the top of a list.
      const createdAt = Timestamp.fromMillis(now - index);
      batch.set(refs[index], { ...item, checklistId, createdAt, createdBy, checkedAt } satisfies ChecklistItem);
    }),
  );
  return () => writeAll(refs.map((ref) => (batch) => void batch.delete(ref)));
}

export function setChecklistItemText(householdId: string, itemId: string, text: string): void {
  fireAndForget(updateDoc(doc(itemsCollection(householdId), itemId), { text }));
}

/** `undefined` removes the due date. */
export function setChecklistItemDue(householdId: string, itemId: string, dueOn: string | undefined): void {
  fireAndForget(updateDoc(doc(itemsCollection(householdId), itemId), { dueOn: dueOn ?? deleteField() }));
}

/** Empty text removes the note. */
export function setChecklistItemNote(householdId: string, itemId: string, note: string): void {
  fireAndForget(updateDoc(doc(itemsCollection(householdId), itemId), { note: note || deleteField() }));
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

/** To use a list again: done entries become open. Without their due dates, which are over by then. */
export function putItemsBack(householdId: string, items: WithId<ChecklistItem>[], personId: string): Undo {
  const col = itemsCollection(householdId);
  writeAll(
    items.map((item) => (batch) => {
      batch.update(doc(col, item.id), { checkedAt: null, ...(item.dueOn && { dueOn: deleteField() }) });
    }),
  );
  return () => {
    const now = Timestamp.now();
    writeAll(
      items.map(({ id, dueOn }) => (batch) => {
        batch.update(doc(col, id), { checkedAt: now, checkedBy: personId, ...(dueOn && { dueOn }) });
      }),
    );
  };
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
