import type { Ingredient, WithId } from '../../schema';
import { findIngredient, misspelledIngredients, suggestIngredients } from '../lib/catalog';
import { similarIngredients } from '../modules/recipes/editor';

/** Items that may be the same thing under another name: typing mistakes first, then names that contain each other. */
export function resemblingItems<T extends Ingredient>(name: string, catalog: WithId<T>[], limit = 5): WithId<T>[] {
  return [...new Set([...misspelledIngredients(name, catalog), ...similarIngredients(name, catalog)])].slice(0, limit);
}

export interface ItemSearch<T extends Ingredient> {
  /** The item that goes by exactly this name. The same matching as when adding to the shopping list. */
  match?: WithId<T>;
  /** Everything that fits, the best one first. */
  found: WithId<T>[];
  /** Only if nothing was found: what may have been meant. */
  resembling: WithId<T>[];
}

export function searchItems<T extends Ingredient>(text: string, catalog: WithId<T>[]): ItemSearch<T> {
  const match = findIngredient(text, catalog);
  // A singular/plural match ("onions" → "onion") does not contain the text literally but belongs here.
  const found = [...new Set([...(match ? [match] : []), ...suggestIngredients(text, catalog, Infinity)])];
  return { match, found, resembling: found.length === 0 ? resemblingItems(text, catalog, 3) : [] };
}
