import type { Ingredient, RecipeDraft } from '../../../schema';
import { normalizeName } from '../../lib/catalog';

/**
 * Search in the recipe list: the search text must be a substring of the name, an ingredient line or
 * the name of a linked item, so "lentils" also finds the soup that contains lentils.
 * An empty search text matches everything. Without `catalog` (drafts) only name and lines count.
 */
export function matchesSearch(
  recipe: Pick<RecipeDraft['recipe'], 'name' | 'ext'>,
  search: string,
  catalog?: Map<string, Pick<Ingredient, 'name'>>,
): boolean {
  const needle = normalizeName(search);
  if (!needle) return true;
  const texts = [
    recipe.name,
    ...recipe.ext.ingredients.flatMap((entry) => [
      entry.raw,
      (entry.ingredientId !== null && catalog?.get(entry.ingredientId)?.name) || '',
    ]),
  ];
  return texts.some((text) => normalizeName(text).includes(needle));
}
