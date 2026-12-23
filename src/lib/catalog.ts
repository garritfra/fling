import type { Ingredient, WithId } from '../../schema';
import { compareText } from '../i18n/core';

/** Lower case, trimmed, whitespace collapsed. Basis for matching against the catalog. */
export function normalizeName(name: string): string {
  return name.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
}

/** Rough singular/plural matching for German ("Tomaten"/"Tomate") and English ("onions"/"onion"). */
function stem(normalized: string): string {
  const strip = (word: string, ending: RegExp) => {
    const stripped = word.replace(ending, '');
    return stripped.length >= 3 ? stripped : word;
  };
  // The plural "s" goes first, so that "onions" and "onion" end up the same. "berry" matches "berries".
  return strip(strip(normalized, /s$/), /(en|n|e)$/).replace(/y$/, 'i');
}

function namesOf(ingredient: Ingredient): string[] {
  return [ingredient.nameNormalized, ...ingredient.aliases];
}

/**
 * Finds an item by `nameNormalized` and `aliases`.
 * Without an exact match, a unique singular/plural match is accepted.
 */
export function findIngredient<T extends Ingredient>(name: string, catalog: WithId<T>[]): WithId<T> | undefined {
  const normalized = normalizeName(name);
  if (!normalized) return undefined;

  const exact = catalog.find((i) => namesOf(i).includes(normalized));
  if (exact) return exact;

  const target = stem(normalized);
  const fuzzy = catalog.filter((i) => namesOf(i).some((n) => stem(n) === target));
  return fuzzy.length === 1 ? fuzzy[0] : undefined;
}

/**
 * Items to suggest while a name is being typed, the best ones first: names that start with the text,
 * then words within a name ("oil" -> "Olive oil"), then any other part, which German compounds need
 * ("milch" -> "Hafermilch"). The last one only applies from three letters on, otherwise nearly
 * everything would match.
 */
export function suggestIngredients<T extends Ingredient>(text: string, catalog: WithId<T>[], limit = 5): WithId<T>[] {
  const query = normalizeName(text);
  if (!query) return [];

  const rank = (name: string): number => {
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.split(/[\s-]+/).some((word) => word.startsWith(query)) || name.includes(` ${query}`)) return 2;
    return query.length >= 3 && name.includes(query) ? 3 : Infinity;
  };

  return catalog
    .map((ingredient) => ({ ingredient, rank: Math.min(...namesOf(ingredient).map(rank)) }))
    .filter((match) => match.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || compareText(a.ingredient.name, b.ingredient.name))
    .slice(0, limit)
    .map(({ ingredient }) => ingredient);
}

/** The other item that already goes by this name or alias. Unlike `findIngredient`, similar names do not count. */
export function nameOwner<T extends Ingredient>(name: string, catalog: WithId<T>[], ownId: string): WithId<T> | undefined {
  const normalized = normalizeName(name);
  return catalog.find((other) => other.id !== ownId && namesOf(other).includes(normalized));
}

/** Defines what a new item created from a name looks like. */
export function newIngredient(name: string, labelIds: string[] = [], pantryStaple = false): Ingredient {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  return {
    name: trimmed.charAt(0).toUpperCase() + trimmed.slice(1),
    nameNormalized: normalizeName(trimmed),
    aliases: [],
    labelIds,
    pantryStaple,
  };
}

/** Merging: `source` becomes an alias of `target`. Returns the new aliases of `target`. */
export function mergedAliases(target: Ingredient, source: Ingredient): string[] {
  const all = new Set([...target.aliases, source.nameNormalized, ...source.aliases]);
  all.delete(target.nameNormalized);
  return [...all];
}

/** Merging: `target` also receives the labels of `source`. */
export function mergedLabelIds(target: Ingredient, source: Ingredient): string[] {
  return [...new Set([...target.labelIds, ...source.labelIds])];
}
