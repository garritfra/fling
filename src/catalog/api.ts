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
import { ALL_LIST_ID, ALL_LIST_NAME } from '../lib/lists';

/**
 * Der Katalog des Haushalts: Artikel, Labels und Listen. Wird von allen Modulen genutzt.
 * Wie überall: Schreibvorgänge ohne await, sie wirken sofort im lokalen Cache.
 */

const ingredientsCollection = (householdId: string) => householdCollection(householdId, 'ingredients');
const labelsCollection = (householdId: string) => householdCollection(householdId, 'labels');
const listsCollection = (householdId: string) => householdCollection(householdId, 'lists');

// ---------------------------------------------------------------------------
// Artikel
// ---------------------------------------------------------------------------

export function useIngredients(householdId: string) {
  return useQuery(`ingredients:${householdId}`, () => ingredientsCollection(householdId), Ingredient);
}

/** Legt einen Artikel an und liefert sofort seine ID. Neue Artikel starten ohne Label. */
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

/** Ein Label an- oder abwählen. arrayUnion/arrayRemove, damit zwei Geräte sich nicht überschreiben. */
export function setIngredientLabel(householdId: string, ingredientId: string, labelId: string, selected: boolean): void {
  fireAndForget(
    updateDoc(doc(ingredientsCollection(householdId), ingredientId), {
      labelIds: selected ? arrayUnion(labelId) : arrayRemove(labelId),
    }),
  );
}

/** Merkt sich einen weiteren Namen für den Artikel, z. B. "Knoblauchzehe" für "Knoblauch". */
export function addAlias(householdId: string, ingredientId: string, alias: string): void {
  const normalized = normalizeName(alias);
  if (!normalized) return;
  fireAndForget(updateDoc(doc(ingredientsCollection(householdId), ingredientId), { aliases: arrayUnion(normalized) }));
}

export function removeAlias(householdId: string, ingredientId: string, alias: string): void {
  fireAndForget(updateDoc(doc(ingredientsCollection(householdId), ingredientId), { aliases: arrayRemove(alias) }));
}

/**
 * Doppelte Artikel zusammenführen: `source` wird zum Alias von `target` und gelöscht.
 * Verweise anderer Module müssen vorher über deren eigene Funktionen umgehängt werden.
 */
export function mergeIngredientInto(householdId: string, target: WithId<Ingredient>, source: WithId<Ingredient>): void {
  const col = ingredientsCollection(householdId);
  fireAndForget(
    updateDoc(doc(col, target.id), { aliases: mergedAliases(target, source), labelIds: mergedLabelIds(target, source) }),
  );
  fireAndForget(deleteDoc(doc(col, source.id)));
}

/**
 * Löscht den Artikel. Einträge anderer Module, die auf ihn verweisen, räumt der Aufrufer vorher
 * über deren Schnittstellen auf (Einkaufsliste). Rezepte behalten ihre Zutatenzeilen als Text.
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

/** Löscht das Label und entfernt es von allen Artikeln und aus allen Listen. */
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
// Listen
// ---------------------------------------------------------------------------

/** Alle Listen des Haushalts. Die eingebaute Liste "Alle" ist nur dabei, wenn ihre Reihenfolge gespeichert wurde. */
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
 * Setzt die Labels einer Liste in Laufreihenfolge. Für "Alle" (`ALL_LIST_ID`) wird damit nur die
 * Reihenfolge festgelegt; das Dokument entsteht beim ersten Sortieren.
 */
export function setListLabels(householdId: string, listId: string, labelIds: string[]): void {
  const ref = doc(listsCollection(householdId), listId);
  if (listId === ALL_LIST_ID) {
    const list: List = { name: ALL_LIST_NAME, labelIds, createdAt: Timestamp.fromMillis(0) };
    fireAndForget(setDoc(ref, list));
  } else {
    fireAndForget(updateDoc(ref, { labelIds }));
  }
}

export function deleteList(householdId: string, listId: string): void {
  if (listId === ALL_LIST_ID) return;
  fireAndForget(deleteDoc(doc(listsCollection(householdId), listId)));
}
