import type { RecipeIngredientEntry } from '../../../schema';
import { formatAmount, formatNumber } from '../../lib/units';
import { parseRecipeLine } from './ingredientLine';

/**
 * Scaling servings: the stored amounts are for the base servings of the recipe.
 * They are only scaled for display and when the recipe is added to the shopping list.
 */
export function scaleFactor(servings: number, baseServings: number): number {
  return servings > 0 && baseServings > 0 ? servings / baseServings : 1;
}

export interface DisplayIngredient {
  /** "300 g", "2"; empty if the line has no amount. */
  amount: string;
  name: string;
  /** Note from the original line ("finely chopped"). */
  note?: string;
}

/** Ingredient for display: scaled amount plus name and note from the original line. */
export function displayIngredient(
  entry: Pick<RecipeIngredientEntry, 'raw' | 'amount' | 'unit'>,
  factor = 1,
): DisplayIngredient {
  // Without an amount there is nothing to scale, the original line says the most ("some lemon juice").
  if (entry.amount === undefined) return { amount: '', name: entry.raw.trim() };

  const scaled = entry.amount * factor;
  const unit = entry.unit ?? 'stk';
  const { name, note } = parseRecipeLine(entry.raw);
  return {
    // "6 apples" instead of "6 pcs. apples"
    amount: unit === 'stk' ? formatNumber(scaled) : formatAmount(scaled, unit),
    name,
    // Nested parentheses in the original line would otherwise leave remnants.
    ...(note ? { note: note.replace(/[()]/g, '').replace(/\s+/g, ' ').trim() } : {}),
  };
}
