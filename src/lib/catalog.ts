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

const PLURAL_ENDINGS = ['e', 'er', 'en', 'n', 's', 'es'];

/** An added "s" only counts from three letters on: German "Ei" (egg) and "Eis" (ice cream) are different things. */
export function isPlural(singular: string, plural: string): boolean {
  const ending = plural.slice(singular.length);
  return PLURAL_ENDINGS.includes(ending) && (singular.length >= 3 || !ending.endsWith('s'));
}

/**
 * Items that resemble a name, the best one first. Basis for the suggestion below a "new" line
 * ("or wheat flour?"). It is only assigned if the user taps it.
 *
 * Whole words and the start or end of a word count ("flour" -> "wheat flour", "garlic cloves" ->
 * "garlic"), not arbitrary substrings: "ice" should not suggest "spices".
 */
export function similarIngredients<T extends Ingredient>(name: string, catalog: WithId<T>[]): WithId<T>[] {
  const query = normalizeName(name);
  if (query.length < 2) return [];
  const queryWords = query.split(' ');

  const rank = (candidate: string): number | undefined => {
    if (candidate === query) return 0;
    // A whole word matches: "fresh parsley" and "parsley".
    if (queryWords.includes(candidate) || candidate.split(' ').includes(query)) return 1;
    // Singular and plural where the catalog matching does not apply, e.g. for very short words.
    const [shorter, longer] = candidate.length < query.length ? [candidate, query] : [query, candidate];
    if (longer.startsWith(shorter) && isPlural(shorter, longer)) return 1;
    // The item is a kind of what was typed: "berries" and "strawberries".
    if (candidate.endsWith(query) || (query.length >= 3 && candidate.startsWith(query))) return 2;
    // What was typed builds on the item: "cornstarch" and "corn".
    if (candidate.length >= 4 && (query.startsWith(candidate) || query.endsWith(candidate))) return 3;
    return undefined;
  };

  return catalog
    .flatMap((ingredient) => {
      const ranks = namesOf(ingredient).map(rank).filter((r) => r !== undefined);
      return ranks.length > 0 ? [{ ingredient, rank: Math.min(...ranks) }] : [];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Math.abs(a.ingredient.nameNormalized.length - query.length) -
          Math.abs(b.ingredient.nameNormalized.length - query.length) ||
        compareText(a.ingredient.name, b.ingredient.name),
    )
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

/** Creates an item the first time a name comes up and returns the same id from then on. `create` returns the id. */
export function oncePerName(create: (name: string) => string): (name: string) => string {
  const ids = new Map<string, string>();
  return (name) => {
    const key = normalizeName(name);
    const id = ids.get(key) ?? create(name);
    ids.set(key, id);
    return id;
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
