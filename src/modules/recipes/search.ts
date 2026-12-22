import type { Ingredient, RecipeDraft } from '../../../schema';
import { normalizeName } from '../../lib/catalog';

/**
 * Suche in der Rezeptliste: Der Suchtext muss als Teilstring im Namen, in einer Zutatenzeile oder
 * im Namen eines verknüpften Artikels stecken – "linsen" findet auch die Suppe, in der Linsen sind.
 * Ein leerer Suchtext trifft alles. Ohne `catalog` (Entwürfe) zählen nur Name und Zeilen.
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
