import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  doc,
  getDocFromCache,
  setDoc,
  updateDoc,
} from '@react-native-firebase/firestore';
import { Ingredient, Label, List, type WithId } from '../../schema';
import { fireAndForget, writeAll, type Batch } from '../core/firebase';
import { householdCollection } from '../core/paths';
import { useQuery } from '../core/useQuery';
import { mergedAliases, mergedFitsNoLabel, mergedLabelIds, newIngredient, normalizeName } from '../lib/catalog';
import { ALL_LIST_ID, reinsertedIds, replacedLabelIds } from '../lib/lists';
import { combineUndo, type Undo } from '../lib/undo';

/**
 * The household's catalog: items, labels and lists. Used by all modules.
 * As everywhere: writes are not awaited, they take effect in the local cache immediately.
 */

const ingredientsCollection = (householdId: string) => householdCollection(householdId, 'ingredients');
const labelsCollection = (householdId: string) => householdCollection(householdId, 'labels');
const listsCollection = (householdId: string) => householdCollection(householdId, 'lists');

/** The document as it is stored, for bringing it back. */
function withoutId<T extends object>(document: WithId<T>): Omit<WithId<T>, 'id'> {
  const { id, ...data } = document;
  return data;
}

// ---------------------------------------------------------------------------
// Items (called "ingredients" in code and Firestore)
// ---------------------------------------------------------------------------

/** `confirmed`: see `useQuery`. */
export function useIngredients(householdId: string, confirmed = false) {
  return useQuery(`ingredients:${householdId}`, () => ingredientsCollection(householdId), Ingredient, confirmed);
}

/** Creates an item and returns its id immediately. New items start without a label. */
export function createIngredient(householdId: string, name: string, labelIds: string[] = [], pantryStaple = false): string {
  const ref = doc(ingredientsCollection(householdId));
  fireAndForget(setDoc(ref, newIngredient(name, labelIds, pantryStaple)));
  return ref.id;
}

export function updateIngredient(
  householdId: string,
  ingredientId: string,
  changes: Partial<Pick<Ingredient, 'name' | 'pantryStaple'>>,
): void {
  const update: Partial<Ingredient> = { ...changes };
  if (changes.name !== undefined) update.nameNormalized = normalizeName(changes.name);
  fireAndForget(updateDoc(doc(ingredientsCollection(householdId), ingredientId), update));
}

/**
 * Selects or deselects a label. arrayUnion/arrayRemove keep two devices from overwriting each other.
 * Either way, "fits no label" does not apply anymore: without its last label, the item has to be sorted again.
 */
export function setIngredientLabel(householdId: string, ingredientId: string, labelId: string, selected: boolean): void {
  fireAndForget(
    updateDoc(doc(ingredientsCollection(householdId), ingredientId), {
      labelIds: selected ? arrayUnion(labelId) : arrayRemove(labelId),
      fitsNoLabel: false,
    }),
  );
}

/** Sorts the item under "Other", which takes the place of its labels, or takes that back. */
export function setFitsNoLabel(householdId: string, ingredient: WithId<Ingredient>, value: boolean): void {
  const { id, labelIds } = ingredient;
  fireAndForget(
    updateDoc(doc(ingredientsCollection(householdId), id), {
      fitsNoLabel: value,
      // Only the known ones: a label that somebody else gives at the same time wins.
      ...(value && labelIds.length > 0 ? { labelIds: arrayRemove(...labelIds) } : {}),
    }),
  );
}

/** Remembers another name for the item, e.g. "garlic clove" for "garlic". */
export function addAlias(householdId: string, ingredientId: string, alias: string): void {
  const normalized = normalizeName(alias);
  if (!normalized) return;
  fireAndForget(updateDoc(doc(ingredientsCollection(householdId), ingredientId), { aliases: arrayUnion(normalized) }));
}

export function removeAlias(householdId: string, ingredientId: string, alias: string): void {
  fireAndForget(updateDoc(doc(ingredientsCollection(householdId), ingredientId), { aliases: arrayRemove(alias) }));
}

export interface IngredientChanges {
  addLabels: string[];
  removeLabels: string[];
  pantryStaple?: boolean;
}

/** Changes several items at once. Only writes, and only undoes, what is really different for each item. */
export function changeIngredients(householdId: string, ingredients: WithId<Ingredient>[], changes: IngredientChanges): Undo {
  const col = ingredientsCollection(householdId);
  const undos: Undo[] = [];
  const writes = ingredients.flatMap((ingredient) => {
    const ref = doc(col, ingredient.id);
    const add = changes.addLabels.filter((id) => !ingredient.labelIds.includes(id));
    const remove = changes.removeLabels.filter((id) => ingredient.labelIds.includes(id));
    const { pantryStaple } = changes;
    const pantry = pantryStaple !== undefined && pantryStaple !== ingredient.pantryStaple;
    // A field can only be written once per update, hence one update each for adding and removing.
    const steps = (added: string[], removed: string[], staple: boolean | undefined, fitsNoLabel = false) => [
      ...(added.length > 0 ? [{ labelIds: arrayUnion(...added), fitsNoLabel }] : []),
      ...(removed.length > 0 ? [{ labelIds: arrayRemove(...removed), fitsNoLabel }] : []),
      ...(staple !== undefined ? [{ pantryStaple: staple }] : []),
    ];
    const forward = steps(add, remove, pantry ? pantryStaple : undefined);
    if (forward.length > 0) {
      // Not in one batch: if someone deletes one of the items, the others are still undone.
      undos.push(() => {
        steps(remove, add, pantry ? ingredient.pantryStaple : undefined, ingredient.fitsNoLabel).forEach((step) => fireAndForget(updateDoc(ref, step)));
      });
    }
    return forward.map((step) => (batch: Batch) => void batch.update(ref, step));
  });
  writeAll(writes);
  return combineUndo(...undos);
}

/**
 * Merges duplicate items: the `sources` become aliases of `target` and are deleted.
 * References from other modules must be moved first, through those modules' own functions.
 */
export function mergeIngredientsInto(householdId: string, target: WithId<Ingredient>, sources: WithId<Ingredient>[]): void {
  const col = ingredientsCollection(householdId);
  const merged = sources.reduce<Ingredient>(
    (result, source) => ({
      ...result,
      aliases: mergedAliases(result, source),
      labelIds: mergedLabelIds(result, source),
      fitsNoLabel: mergedFitsNoLabel(result, source),
    }),
    target,
  );
  writeAll([
    (batch) => {
      const { aliases, labelIds, fitsNoLabel = false } = merged;
      batch.update(doc(col, target.id), { aliases, labelIds, fitsNoLabel });
    },
    ...sources.map((source) => (batch: Batch) => void batch.delete(doc(col, source.id))),
  ]);
}

/**
 * Deletes the items. The caller first cleans up entries of other modules that refer to them, through
 * their interfaces (shopping list). Recipes keep their ingredient lines as text.
 */
export function deleteIngredients(householdId: string, ingredients: WithId<Ingredient>[]): Undo {
  const col = ingredientsCollection(householdId);
  writeAll(ingredients.map((ingredient) => (batch) => void batch.delete(doc(col, ingredient.id))));
  return () => writeAll(ingredients.map((ingredient) => (batch) => void batch.set(doc(col, ingredient.id), withoutId(ingredient))));
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export function useLabels(householdId: string) {
  return useQuery(`labels:${householdId}`, () => labelsCollection(householdId), Label);
}

export function createLabel(householdId: string, name: string): string {
  const ref = doc(labelsCollection(householdId));
  const label: Label = { name: name.trim(), createdAt: Timestamp.now() };
  fireAndForget(setDoc(ref, label));
  return ref.id;
}

export function renameLabel(householdId: string, labelId: string, name: string): void {
  fireAndForget(updateDoc(doc(labelsCollection(householdId), labelId), { name: name.trim() }));
}

/** Merges duplicate labels: whatever has one of `sourceIds` gets `targetId` instead, and the sources are deleted. */
export function mergeLabelsInto(
  householdId: string,
  targetId: string,
  sourceIds: string[],
  ingredients: WithId<Ingredient>[],
  lists: WithId<List>[],
): void {
  const has = (entry: { labelIds: string[] }) => entry.labelIds.some((id) => sourceIds.includes(id));
  writeAll([
    ...ingredients.filter(has).flatMap((ingredient) => {
      const ref = doc(ingredientsCollection(householdId), ingredient.id);
      return [
        (batch: Batch) => void batch.update(ref, { labelIds: arrayUnion(targetId) }),
        (batch: Batch) => void batch.update(ref, { labelIds: arrayRemove(...sourceIds) }),
      ];
    }),
    ...lists.filter(has).map((list) => (batch: Batch) => {
      batch.update(doc(listsCollection(householdId), list.id), {
        labelIds: replacedLabelIds(list.labelIds, sourceIds, targetId),
      });
    }),
    // Last, so that an interrupted sync does not leave items without any of the labels.
    ...sourceIds.map((id) => (batch: Batch) => void batch.delete(doc(labelsCollection(householdId), id))),
  ]);
}

/** Deletes the labels and removes them from all items and lists. */
export function deleteLabels(
  householdId: string,
  labels: WithId<Label>[],
  ingredients: WithId<Ingredient>[],
  lists: WithId<List>[],
): Undo {
  const ids = labels.map((label) => label.id);
  const has = (entry: { labelIds: string[] }) => entry.labelIds.some((id) => ids.includes(id));
  const affected = ingredients.filter(has);
  const affectedLists = lists.filter(has);
  writeAll([
    ...affected.map((ingredient) => (batch: Batch) => {
      batch.update(doc(ingredientsCollection(householdId), ingredient.id), { labelIds: arrayRemove(...ids), fitsNoLabel: false });
    }),
    ...affectedLists.map((list) => (batch: Batch) => {
      batch.update(doc(listsCollection(householdId), list.id), { labelIds: arrayRemove(...ids) });
    }),
    ...ids.map((id) => (batch: Batch) => void batch.delete(doc(labelsCollection(householdId), id))),
  ]);
  return () => {
    writeAll(labels.map((label) => (batch) => void batch.set(doc(labelsCollection(householdId), label.id), withoutId(label))));
    for (const ingredient of affected) {
      const own = ingredient.labelIds.filter((id) => ids.includes(id));
      fireAndForget(updateDoc(doc(ingredientsCollection(householdId), ingredient.id), { labelIds: arrayUnion(...own) }));
    }
    affectedLists.forEach((list) => fireAndForget(restoreListLabels(householdId, list, ids)));
  };
}

/** Puts deleted labels back in their place in the list. */
async function restoreListLabels(householdId: string, before: WithId<List>, removed: string[]): Promise<void> {
  const ref = doc(listsCollection(householdId), before.id);
  // From the cache, so that it also works offline. The list was just shown, so it is there.
  const current = List.safeParse((await getDocFromCache(ref)).data());
  if (!current.success) return;
  await updateDoc(ref, { labelIds: reinsertedIds(current.data.labelIds, before.labelIds, removed) });
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/** All lists of the household. The built-in list "All" is only included once its order was saved. */
export function useLists(householdId: string) {
  return useQuery(`lists:${householdId}`, () => listsCollection(householdId), List);
}

export function createList(householdId: string, name: string): string {
  const ref = doc(listsCollection(householdId));
  const list: List = { name: name.trim(), labelIds: [], createdAt: Timestamp.now() };
  fireAndForget(setDoc(ref, list));
  return ref.id;
}

export function renameList(householdId: string, listId: string, name: string): void {
  fireAndForget(updateDoc(doc(listsCollection(householdId), listId), { name: name.trim() }));
}

/**
 * Sets the labels of a list in walking order. For "All" (`ALL_LIST_ID`) this only defines the
 * order; the document is created the first time it is sorted.
 */
export function setListLabels(householdId: string, listId: string, labelIds: string[]): void {
  const ref = doc(listsCollection(householdId), listId);
  if (listId === ALL_LIST_ID) {
    // The stored name is never shown: the UI translates the name of the built-in list.
    const list: List = { name: 'All', labelIds, createdAt: Timestamp.fromMillis(0) };
    fireAndForget(setDoc(ref, list));
  } else {
    fireAndForget(updateDoc(ref, { labelIds }));
  }
}

/** Sets the order of the household's own lists. Each list only stores its place. */
export function setListOrder(householdId: string, listIds: string[]): void {
  writeAll(listIds.map((id, position) => (batch) => void batch.update(doc(listsCollection(householdId), id), { position })));
}

export function deleteLists(householdId: string, lists: WithId<List>[]): Undo {
  const own = lists.filter((list) => list.id !== ALL_LIST_ID);
  const col = listsCollection(householdId);
  writeAll(own.map((list) => (batch) => void batch.delete(doc(col, list.id))));
  return () => writeAll(own.map((list) => (batch) => void batch.set(doc(col, list.id), withoutId(list))));
}
