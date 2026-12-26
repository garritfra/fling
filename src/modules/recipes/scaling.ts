import type { RecipeIngredientEntry, Unit } from '../../../schema';
import { currentLanguage, translators, type Language } from '../../i18n/core';
import { formatAmount, formatNumber, unitLabel } from '../../lib/units';
import { parseRecipeLine } from './ingredientLine';

/**
 * Scaling servings: the stored amounts are for the base servings of the recipe.
 * They are only scaled for display and when the recipe is added to the shopping list.
 */
export function scaleFactor(servings: number, baseServings: number): number {
  return servings > 0 && baseServings > 0 ? servings / baseServings : 1;
}

/** "1 serving", "4 servings" */
export function servingsText(servings: number, language: Language): string {
  const t = translators[language];
  return servings === 1 ? t('recipe.oneServing') : t('recipe.servingsCount', { amount: formatNumber(servings, language) });
}

const FRACTIONS: [number, string][] = [
  [0, ''],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [1, ''],
];

/** 1.75 -> "1¾". Less than ¼ stays a decimal, because rounding would change it too much. */
function kitchenNumber(value: number, language: Language): string {
  if (value < 0.2) return formatNumber(value, language);
  const whole = Math.floor(value);
  const rest = value - whole;
  const [nearest, sign] = FRACTIONS.reduce((best, next) => (Math.abs(next[0] - rest) < Math.abs(best[0] - rest) ? next : best));
  if (nearest === 1) return formatNumber(whole + 1, language);
  if (value < 1 && nearest === 0) return '¼';
  return whole > 0 ? `${whole}${sign}` : sign;
}

/**
 * Scaled amounts as they can be measured in a kitchen: 437.5 g -> "440 g", 5.25 tbsp -> "5¼ tbsp".
 * Only for display. Weights and volumes change by 5 % at most, small ones (yeast, gelatin) by next to nothing.
 */
function kitchenAmount(amount: number, unit: Unit, language: Language): string {
  if (unit === 'g' || unit === 'ml') {
    const step = amount >= 100 ? 10 : amount >= 50 ? 5 : amount >= 10 ? 1 : 0;
    return formatAmount(step ? Math.round(amount / step) * step : amount, unit, language);
  }
  const number = kitchenNumber(amount, language);
  return unit === 'stk' ? number : `${number} ${unitLabel(unit, amount, language)}`;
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
  language: Language = currentLanguage(),
): DisplayIngredient {
  // Without an amount there is nothing to scale, the original line says the most ("some lemon juice").
  if (entry.amount === undefined) return { amount: '', name: entry.raw.trim() };

  const scaled = entry.amount * factor;
  const unit = entry.unit ?? 'stk';
  const { name, note } = parseRecipeLine(entry.raw);
  return {
    // "6 apples" instead of "6 pcs. apples"
    // Unscaled amounts stay exactly as in the recipe.
    amount:
      factor !== 1
        ? kitchenAmount(scaled, unit, language)
        : unit === 'stk'
          ? formatNumber(scaled, language)
          : formatAmount(scaled, unit, language),
    name,
    // Nested parentheses in the original line would otherwise leave remnants.
    ...(note ? { note: note.replace(/[()]/g, '').replace(/\s+/g, ' ').trim() } : {}),
  };
}
