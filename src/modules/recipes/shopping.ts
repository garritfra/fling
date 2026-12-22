import type { Ingredient, Recipe, ShoppingItem, Unit, WithId } from '../../../schema';
import { currentLanguage, translators, type Language } from '../../i18n/core';
import { formatTotals, sumAmounts } from '../shopping/grouping';
import { normalizeName } from '../../lib/catalog';
import { isPortionWord, parseRecipeLine } from './ingredientLine';
import { resolveIngredient } from './resolve';
import { scaleFactor } from './scaling';

/**
 * Adding a recipe to the shopping list: scale amounts, combine them per ingredient and turn them into
 * what you need in the shop. Pantry items are only marked, the review step decides whether they go on
 * the list anyway.
 */
export interface ShoppingCandidate {
  /** Unique within the recipe. */
  key: string;
  /** Missing if the item no longer exists: it is created again as `name` when adding. */
  ingredientId?: string;
  name: string;
  /** In the base unit; missing if the amount says nothing when shopping ("2 tbsp oil", "1 pinch of salt"). */
  amount?: number;
  unit?: Unit;
  pantryStaple: boolean;
}

/** Units that are bought whole. */
const WHOLE_UNITS: Unit[] = ['stk', 'bund', 'dose', 'packung'];
/** Kitchen measures say nothing in the shop. */
const KITCHEN_UNITS: Unit[] = ['el', 'tl', 'prise'];

function shoppingAmount(
  entry: Recipe['ext']['ingredients'][number],
  factor: number,
): { amount: number; unit: Unit } | undefined {
  if (entry.amount === undefined) return undefined;
  const unit = entry.unit ?? 'stk';
  if (KITCHEN_UNITS.includes(unit)) return undefined;
  if (unit === 'stk') {
    // "2 cloves of garlic", "2 garlic cloves": a small portion, what you buy is the ingredient.
    const { countWord, name } = parseRecipeLine(entry.raw);
    if (isPortionWord(countWord) || /(?:zehen?|\s(?:cloves?|leaf|leaves|sprigs?|slices?))$/i.test(name)) return undefined;
  }
  return { amount: entry.amount * factor, unit };
}

export function shoppingCandidates(
  recipe: Pick<Recipe, 'ext'>,
  servings: number,
  catalog: WithId<Ingredient>[],
): ShoppingCandidate[] {
  const factor = scaleFactor(servings, recipe.ext.servings);
  const merged = new Map<string, ShoppingCandidate>();

  for (const entry of recipe.ext.ingredients) {
    const ingredient = resolveIngredient(entry, catalog);
    const name = ingredient?.name ?? parseRecipeLine(entry.raw).ingredientName;
    const scaled = shoppingAmount(entry, factor);
    const key = `${ingredient?.id ?? `new:${normalizeName(name)}`}:${scaled?.unit ?? ''}`;
    const existing = merged.get(key);
    if (existing) {
      if (scaled && existing.amount !== undefined) existing.amount += scaled.amount;
      continue;
    }
    merged.set(key, {
      key,
      ...(ingredient ? { ingredientId: ingredient.id } : {}),
      name,
      ...scaled,
      pantryStaple: ingredient?.pantryStaple ?? false,
    });
  }

  return [...merged.values()].map((candidate) => {
    if (candidate.amount === undefined || !candidate.unit) return candidate;
    const whole = WHOLE_UNITS.includes(candidate.unit);
    // There are no half eggs; grams and milliliters are rounded to whole numbers.
    return { ...candidate, amount: whole ? Math.ceil(candidate.amount - 1e-9) : Math.max(1, Math.round(candidate.amount)) };
  });
}

/**
 * Note in the review step for items that are already open (not checked) on the shopping list:
 * "already on the list: 500 g", without an amount if none of the open entries has one.
 * The key is the `ingredientId`.
 */
export function alreadyOnList(
  items: Pick<ShoppingItem, 'ingredientId' | 'amount' | 'unit' | 'checkedAt'>[],
  language: Language = currentLanguage(),
): Map<string, string> {
  const t = translators[language];
  const open = new Map<string, Pick<ShoppingItem, 'amount' | 'unit'>[]>();
  for (const item of items) {
    if (item.checkedAt) continue;
    open.set(item.ingredientId, [...(open.get(item.ingredientId) ?? []), item]);
  }
  return new Map(
    [...open].map(([ingredientId, entries]) => {
      const totals = formatTotals(sumAmounts(entries), language);
      return [ingredientId, totals ? t('recipeShopping.onListAmount', { amount: totals }) : t('recipeShopping.onList')];
    }),
  );
}
