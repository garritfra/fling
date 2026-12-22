import type { Ingredient, Recipe, WithId } from '../../../schema';
import { findIngredient } from '../../lib/catalog';
import { parseRecipeLine } from './ingredientLine';

type Entry = Pick<Recipe['ext']['ingredients'][number], 'raw' | 'ingredientId'>;

/**
 * The item behind an ingredient line. If it was deleted, the name in the line counts: if there is an
 * item with that name (again), that one is used. This way a recipe survives the deletion of an item
 * without having to be rewritten.
 */
export function resolveIngredient<T extends Ingredient>(entry: Entry, catalog: WithId<T>[]): WithId<T> | undefined {
  return (
    catalog.find((ingredient) => ingredient.id === entry.ingredientId) ??
    findIngredient(parseRecipeLine(entry.raw).ingredientName, catalog)
  );
}

/** Recipes in which the item is linked as an ingredient. */
export function recipesUsing<T extends Pick<Recipe, 'ext'>>(recipes: T[], ingredientId: string): T[] {
  return recipes.filter((recipe) => recipe.ext.ingredients.some((entry) => entry.ingredientId === ingredientId));
}
