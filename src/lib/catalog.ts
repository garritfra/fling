import type { Ingredient, WithId } from '../../schema';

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
