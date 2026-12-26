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

/** How well a name fits the text typed so far, lower is better. `Infinity`: not at all. */
function matchRank(name: string, query: string): number {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split(/[\s-]+/).some((word) => word.startsWith(query)) || name.includes(` ${query}`)) return 2;
  return query.length >= 3 && name.includes(query) ? 3 : Infinity;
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

  return catalog
    .map((ingredient) => ({ ingredient, rank: Math.min(...namesOf(ingredient).map((name) => matchRank(name, query))) }))
    .filter((match) => match.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || compareText(a.ingredient.name, b.ingredient.name))
    .slice(0, limit)
    .map(({ ingredient }) => ingredient);
}

/** The alias that made `suggestIngredients` find the item, if its name does not explain that. */
export function matchedAlias(ingredient: Ingredient, text: string): string | undefined {
  const query = normalizeName(text);
  if (!query || matchRank(ingredient.nameNormalized, query) < Infinity) return undefined;
  return ingredient.aliases
    .filter((alias) => matchRank(alias, query) < Infinity)
    .sort((a, b) => matchRank(a, query) - matchRank(b, query))[0];
}

/** By how many letters two names differ: added, missing, replaced or swapped with their neighbour. */
function editDistance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const replaced = rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      rows[i][j] = Math.min(replaced, rows[i - 1][j] + 1, rows[i][j - 1] + 1);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

/**
 * Items whose name or alias is probably what was meant ("avocdo" -> "Avocado"), the closest first.
 * Different things can have similar names, so short names do not count ("Ei", "Eis"), and only long ones
 * may differ by two letters ("Tomatoes", "Potatoes").
 */
export function misspelledIngredients<T extends Ingredient>(name: string, catalog: WithId<T>[]): WithId<T>[] {
  const query = normalizeName(name);
  const distance = (other: string): number => {
    const tolerance = Math.min(query.length, other.length) < 4 ? 0 : Math.max(query.length, other.length) < 10 ? 1 : 2;
    if (Math.abs(query.length - other.length) > tolerance) return Infinity;
    const letters = editDistance(query, other);
    return letters <= tolerance ? letters : Infinity;
  };
  return catalog
    .map((ingredient) => ({ ingredient, distance: Math.min(...namesOf(ingredient).map(distance)) }))
    .filter((candidate) => candidate.distance < Infinity)
    .sort((a, b) => a.distance - b.distance || compareText(a.ingredient.name, b.ingredient.name))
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

/** Merging: a label wins. Without one, it is enough if somebody decided for either of them that none fits. */
export function mergedFitsNoLabel(target: Ingredient, source: Ingredient): boolean {
  return mergedLabelIds(target, source).length === 0 && !!(target.fitsNoLabel || source.fitsNoLabel);
}

/** Merging: `target` also receives the labels of `source`. */
export function mergedLabelIds(target: Ingredient, source: Ingredient): string[] {
  return [...new Set([...target.labelIds, ...source.labelIds])];
}
