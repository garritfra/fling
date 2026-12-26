import { Timestamp, doc, query, setDoc, updateDoc, where, writeBatch } from '@react-native-firebase/firestore';
import {
  Recipe,
  RecipeDraft,
  type Ingredient,
  type RecipeDraftSource,
  type SchemaOrgRecipe,
  type SharedRecipe,
  type ShoppingSource,
  type WithId,
} from '../../../schema';
import { createIngredient } from '../../catalog/api';
import { db, fireAndForget, writeAll } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';
import { normalizeName } from '../../lib/catalog';
import type { Undo } from '../../lib/undo';
import { addShoppingItems } from '../shopping/api';
import { planImport, type ImportPlan } from './recipeFiles';
import { restorePages } from './shareApi';
import { fromSharedRecipe } from './sharing';
import type { ShoppingCandidate } from './shopping';

/**
 * Public interface of the recipe module. As everywhere: writes without await, they reach the local
 * cache immediately and sync once the connection is back.
 */

const recipesCollection = (householdId: string) => householdCollection(householdId, 'recipes');
const draftsCollection = (householdId: string) => householdCollection(householdId, 'recipeDrafts');

/** `confirmed`: see `useQuery`. */
export function useRecipes(householdId: string, confirmed = false) {
  return useQuery(`recipes:${householdId}`, () => recipesCollection(householdId), Recipe, confirmed);
}

/** Drafts that still need a review. */
export function usePendingDrafts(householdId: string) {
  return useQuery(
    `recipeDrafts:${householdId}`,
    () => query(draftsCollection(householdId), where('status', '==', 'pending')),
    RecipeDraft,
  );
}

/** A recipe that comes from outside starts as a draft. Returns the ID immediately. */
export function createDraft(
  householdId: string,
  recipe: RecipeDraft['recipe'],
  source: RecipeDraftSource,
  leftOut?: RecipeDraft['leftOut'],
): string {
  const ref = doc(draftsCollection(householdId));
  const draft: RecipeDraft = {
    recipe,
    source,
    ...(leftOut ? { leftOut } : {}),
    status: 'pending',
    createdAt: Timestamp.now(),
  };
  fireAndForget(setDoc(ref, draft));
  return ref.id;
}

export function discardDrafts(householdId: string, draftIds: string[]): Undo {
  const setStatus = (status: RecipeDraft['status']) =>
    draftIds.forEach((id) => fireAndForget(updateDoc(doc(draftsCollection(householdId), id), { status })));
  setStatus('discarded');
  return () => setStatus('pending');
}

/**
 * Saves the reviewed recipe and marks the draft as accepted. The recipe gets the ID of the draft:
 * references to the draft (later `recipeDraftId` in the meal plan) then lead directly to the recipe,
 * and accepting twice does not create a duplicate.
 */
export function acceptDraft(householdId: string, draftId: string, recipe: Omit<Recipe, 'createdAt'>): string {
  const batch = writeBatch(db);
  const entry: Recipe = { ...recipe, createdAt: Timestamp.now() };
  batch.set(doc(recipesCollection(householdId), draftId), entry);
  batch.update(doc(draftsCollection(householdId), draftId), { status: 'accepted' });
  fireAndForget(batch.commit());
  return draftId;
}

/** Recipes created by hand do not come from outside and need no draft. */
export function createRecipe(householdId: string, recipe: Omit<Recipe, 'createdAt'>): string {
  const ref = doc(recipesCollection(householdId));
  const entry: Recipe = { ...recipe, createdAt: Timestamp.now() };
  fireAndForget(setDoc(ref, entry));
  return ref.id;
}

/** What importing these recipes would save. Nothing is written yet. */
export function planRecipes(householdId: string, recipes: SchemaOrgRecipe[], catalog: WithId<Ingredient>[]): ImportPlan {
  const itemsCollection = householdCollection(householdId, 'ingredients');
  return planImport(recipes, catalog, () => doc(itemsCollection).id);
}

/**
 * Saves several recipes that were reviewed together, along with the items they need. Undo removes both,
 * because nobody asked for the items on their own.
 */
export function importRecipes(householdId: string, plan: ImportPlan): { ids: string[]; undo: Undo } {
  const itemsCollection = householdCollection(householdId, 'ingredients');
  const items = plan.items.map(({ id, ...item }) => ({ ref: doc(itemsCollection, id), data: item }));
  const saved = plan.recipes.map((recipe) => ({
    ref: doc(recipesCollection(householdId)),
    data: { ...recipe, createdAt: Timestamp.now() },
  }));
  const all = [...items, ...saved];
  writeAll(all.map(({ ref, data }) => (batch) => void batch.set(ref, data)));
  return {
    ids: saved.map(({ ref }) => ref.id),
    undo: () => writeAll(all.map(({ ref }) => (batch) => void batch.delete(ref))),
  };
}

/** What saving a shared recipe would save. The page has shown all of it, so it needs no draft. */
export function planSharedRecipe(householdId: string, shared: SharedRecipe, catalog: WithId<Ingredient>[]): ImportPlan {
  const plan = planRecipes(householdId, [fromSharedRecipe(shared)], catalog);
  return { ...plan, recipes: plan.recipes.map((recipe) => ({ ...recipe, fromLink: true })) };
}

/** Replaces the whole recipe, except its link. setDoc instead of updateDoc, which would read keys like `@type` as field paths. */
export function updateRecipe(householdId: string, existing: WithId<Recipe>, recipe: Omit<Recipe, 'createdAt'>): void {
  const { createdAt, share, fromLink } = existing;
  const entry: Recipe = { ...recipe, ...(share && { share }), ...(fromLink && { fromLink }), createdAt };
  fireAndForget(setDoc(doc(recipesCollection(householdId), existing.id), entry));
}

export function deleteRecipes(householdId: string, recipes: WithId<Recipe>[]): Undo {
  const col = recipesCollection(householdId);
  writeAll(recipes.map((recipe) => (batch) => void batch.delete(doc(col, recipe.id))));
  return () => {
    writeAll(
      recipes.map(({ id, ...recipe }) => (batch) => {
        batch.set(doc(col, id), recipe);
      }),
    );
    // Their links work again too.
    restorePages(householdId, recipes);
  };
}

/**
 * Adds the selected ingredients of recipes to the shopping list, one entry per ingredient and recipe.
 * They are only combined when the list is displayed. Returns the item id of every candidate, in order.
 * `source`: where the entries come from if not from the recipe itself, e.g. an entry of the meal plan.
 */
export function addCandidatesToShoppingList(
  householdId: string,
  selection: { recipeId: string; candidates: ShoppingCandidate[]; source?: ShoppingSource }[],
  personId: string,
): string[] {
  // Items that no longer exist (deleted) are created again here, once per name.
  const created = new Map<string, string>();
  const idFor = (candidate: ShoppingCandidate) => {
    if (candidate.ingredientId) return candidate.ingredientId;
    const key = normalizeName(candidate.name);
    const id = created.get(key) ?? createIngredient(householdId, candidate.name);
    created.set(key, id);
    return id;
  };
  return selection.flatMap(({ recipeId, candidates, source }) => {
    const items = candidates.map((candidate) => ({
      ingredientId: idFor(candidate),
      amount: candidate.amount,
      unit: candidate.unit,
    }));
    if (items.length > 0) addShoppingItems(householdId, items, source ?? { type: 'recipe', recipeId }, personId);
    return items.map((item) => item.ingredientId);
  });
}

/** When merging catalog items: moves recipes from the merged items (`from`) to the remaining one. */
export function reassignRecipeIngredients(householdId: string, recipes: WithId<Recipe>[], from: string[], to: string): void {
  writeAll(
    recipes
      .filter((recipe) => recipe.ext.ingredients.some((i) => from.includes(i.ingredientId)))
      .map((recipe) => (batch) => {
        const ingredients = recipe.ext.ingredients.map((i) => (from.includes(i.ingredientId) ? { ...i, ingredientId: to } : i));
        batch.update(doc(recipesCollection(householdId), recipe.id), { 'ext.ingredients': ingredients });
      }),
  );
}
