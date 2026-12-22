import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
} from '@react-native-firebase/firestore';
import { Ingredient, Label, List, type WithId } from '../../schema';
import { db, fireAndForget } from '../core/firebase';
import { householdCollection } from '../core/paths';
import { useQuery } from '../core/useQuery';
import { mergedAliases, mergedLabelIds, newIngredient, normalizeName } from '../lib/catalog';
import { ALL_LIST_ID } from '../lib/lists';

/**
 * The household's catalog: items, labels and lists. Used by all modules.
 * As everywhere: writes are not awaited, they take effect in the local cache immediately.
 */

const ingredientsCollection = (householdId: string) => householdCollection(householdId, 'ingredients');
const labelsCollection = (householdId: string) => householdCollection(householdId, 'labels');
const listsCollection = (householdId: string) => householdCollection(householdId, 'lists');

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

/** Selects or deselects a label. arrayUnion/arrayRemove keep two devices from overwriting each other. */
export function setIngredientLabel(householdId: string, ingredientId: string, labelId: string, selected: boolean): void {
  fireAndForget(
    updateDoc(doc(ingredientsCollection(householdId), ingredientId), {
      labelIds: selected ? arrayUnion(labelId) : arrayRemove(labelId),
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

/**
 * Merges duplicate items: `source` becomes an alias of `target` and is deleted.
 * References from other modules must be moved first, through those modules' own functions.
 */
export function mergeIngredientInto(householdId: string, target: WithId<Ingredient>, source: WithId<Ingredient>): void {
  const col = ingredientsCollection(householdId);
  fireAndForget(
    updateDoc(doc(col, target.id), { aliases: mergedAliases(target, source), labelIds: mergedLabelIds(target, source) }),
  );
  fireAndForget(deleteDoc(doc(col, source.id)));
}

/**
 * Deletes the item. The caller first cleans up entries of other modules that refer to it, through
 * their interfaces (shopping list). Recipes keep their ingredient lines as text.
 */
export function deleteIngredient(householdId: string, ingredientId: string): void {
  fireAndForget(deleteDoc(doc(ingredientsCollection(householdId), ingredientId)));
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

/** Deletes the label and removes it from all items and lists. */
export function deleteLabel(
  householdId: string,
  labelId: string,
  ingredients: WithId<Ingredient>[],
  lists: WithId<List>[],
): void {
  const batch = writeBatch(db);
  for (const ingredient of ingredients) {
    if (!ingredient.labelIds.includes(labelId)) continue;
    batch.update(doc(ingredientsCollection(householdId), ingredient.id), { labelIds: arrayRemove(labelId) });
  }
  for (const list of lists) {
    if (!list.labelIds.includes(labelId)) continue;
    batch.update(doc(listsCollection(householdId), list.id), { labelIds: arrayRemove(labelId) });
  }
  batch.delete(doc(labelsCollection(householdId), labelId));
  fireAndForget(batch.commit());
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

export function deleteList(householdId: string, listId: string): void {
  if (listId === ALL_LIST_ID) return;
  fireAndForget(deleteDoc(doc(listsCollection(householdId), listId)));
}
