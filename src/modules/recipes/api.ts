import { Timestamp, deleteDoc, doc, query, setDoc, updateDoc, where, writeBatch } from '@react-native-firebase/firestore';
import { Recipe, RecipeDraft, type RecipeDraftSource, type WithId } from '../../../schema';
import { db, fireAndForget } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';

/**
 * Öffentliche Schnittstelle des Rezept-Moduls. Wie überall: Schreibvorgänge ohne await,
 * sie landen sofort im lokalen Cache und werden synchronisiert, sobald Netz da ist.
 */

const recipesCollection = (householdId: string) => householdCollection(householdId, 'recipes');
const draftsCollection = (householdId: string) => householdCollection(householdId, 'recipeDrafts');

export function useRecipes(householdId: string) {
  return useQuery(`recipes:${householdId}`, () => recipesCollection(householdId), Recipe);
}

/** Entwürfe, die noch geprüft werden müssen. */
export function usePendingDrafts(householdId: string) {
  return useQuery(
    `recipeDrafts:${householdId}`,
    () => query(draftsCollection(householdId), where('status', '==', 'pending')),
    RecipeDraft,
  );
}

/** Alles, was von außen kommt, ist zuerst ein Entwurf. Liefert sofort die ID. */
export function createDraft(householdId: string, recipe: RecipeDraft['recipe'], source: RecipeDraftSource): string {
  const ref = doc(draftsCollection(householdId));
  const draft: RecipeDraft = { recipe, source, status: 'pending', createdAt: Timestamp.now() };
  fireAndForget(setDoc(ref, draft));
  return ref.id;
}

export function discardDraft(householdId: string, draftId: string): void {
  fireAndForget(updateDoc(doc(draftsCollection(householdId), draftId), { status: 'discarded' }));
}

/**
 * Speichert das geprüfte Rezept und markiert den Entwurf als angenommen. Das Rezept bekommt
 * die ID des Entwurfs: Verweise auf den Entwurf (später `recipeDraftId` im Wochenplan) führen
 * damit direkt zum Rezept, und zweimal Annehmen erzeugt kein Duplikat.
 */
export function acceptDraft(householdId: string, draftId: string, recipe: Omit<Recipe, 'createdAt'>): string {
  const batch = writeBatch(db);
  const entry: Recipe = { ...recipe, createdAt: Timestamp.now() };
  batch.set(doc(recipesCollection(householdId), draftId), entry);
  batch.update(doc(draftsCollection(householdId), draftId), { status: 'accepted' });
  fireAndForget(batch.commit());
  return draftId;
}

/** Von Hand angelegte Rezepte kommen nicht von außen und brauchen keinen Entwurf. */
export function createRecipe(householdId: string, recipe: Omit<Recipe, 'createdAt'>): string {
  const ref = doc(recipesCollection(householdId));
  const entry: Recipe = { ...recipe, createdAt: Timestamp.now() };
  fireAndForget(setDoc(ref, entry));
  return ref.id;
}

/** Ersetzt das Rezept als Ganzes. setDoc statt updateDoc: Dort würden Schlüssel wie `@type` als Feldpfade gelesen. */
export function updateRecipe(householdId: string, existing: WithId<Recipe>, recipe: Omit<Recipe, 'createdAt'>): void {
  const entry: Recipe = { ...recipe, createdAt: existing.createdAt };
  fireAndForget(setDoc(doc(recipesCollection(householdId), existing.id), entry));
}

export function deleteRecipe(householdId: string, recipeId: string): void {
  fireAndForget(deleteDoc(doc(recipesCollection(householdId), recipeId)));
}

/** Beim Zusammenführen von Katalog-Einträgen: Rezepte auf die verbleibende Zutat umhängen. */
export function reassignRecipeIngredient(householdId: string, recipes: WithId<Recipe>[], from: string, to: string): void {
  const affected = recipes.filter((recipe) => recipe.ext.ingredients.some((i) => i.ingredientId === from));
  if (affected.length === 0) return;
  const batch = writeBatch(db);
  for (const recipe of affected) {
    const ingredients = recipe.ext.ingredients.map((i) => (i.ingredientId === from ? { ...i, ingredientId: to } : i));
    batch.update(doc(recipesCollection(householdId), recipe.id), { 'ext.ingredients': ingredients });
  }
  fireAndForget(batch.commit());
}
