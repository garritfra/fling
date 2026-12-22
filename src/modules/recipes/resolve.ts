import type { Ingredient, Recipe, WithId } from '../../../schema';
import { findIngredient } from '../../lib/catalog';
import { parseRecipeLine } from './ingredientLine';

type Entry = Pick<Recipe['ext']['ingredients'][number], 'raw' | 'ingredientId'>;

/**
 * Der Artikel hinter einer Zutatenzeile. Wurde er gelöscht, zählt der Name aus der Zeile: Gibt es
 * (wieder) einen Artikel, der so heißt, gilt der. So übersteht ein Rezept das Löschen eines Artikels,
 * ohne dass es umgeschrieben werden muss.
 */
export function resolveIngredient<T extends Ingredient>(entry: Entry, catalog: WithId<T>[]): WithId<T> | undefined {
  return (
    catalog.find((ingredient) => ingredient.id === entry.ingredientId) ??
    findIngredient(parseRecipeLine(entry.raw).ingredientName, catalog)
  );
}

/** Rezepte, in denen der Artikel als Zutat verknüpft ist. */
export function recipesUsing<T extends Pick<Recipe, 'ext'>>(recipes: T[], ingredientId: string): T[] {
  return recipes.filter((recipe) => recipe.ext.ingredients.some((entry) => entry.ingredientId === ingredientId));
}
