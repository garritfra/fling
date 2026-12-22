import type { RecipeIngredientEntry } from '../../../schema';
import { formatAmount, formatNumber } from '../../lib/units';
import { parseRecipeLine } from './ingredientLine';

/**
 * Portionen skalieren: Gespeichert sind die Mengen für die Basis-Portionen des Rezepts.
 * Skaliert wird nur in der Anzeige (und später bei der Übernahme auf die Einkaufsliste).
 */
export function scaleFactor(servings: number, baseServings: number): number {
  return servings > 0 && baseServings > 0 ? servings / baseServings : 1;
}

export interface DisplayIngredient {
  /** "300 g", "2" – leer, wenn die Zeile keine Menge hat. */
  amount: string;
  name: string;
  /** Zusatz aus der Originalzeile ("fein gehackt"). */
  note?: string;
}

/** Zutat für die Anzeige: skalierte Menge plus Name und Zusatz aus der Originalzeile. */
export function displayIngredient(
  entry: Pick<RecipeIngredientEntry, 'raw' | 'amount' | 'unit'>,
  factor = 1,
): DisplayIngredient {
  // Ohne Menge gibt es nichts zu skalieren – die Originalzeile sagt am meisten ("etwas Zitronensaft").
  if (entry.amount === undefined) return { amount: '', name: entry.raw.trim() };

  const scaled = entry.amount * factor;
  const unit = entry.unit ?? 'stk';
  const { name, note } = parseRecipeLine(entry.raw);
  return {
    // "6 Äpfel" statt "6 Stk. Äpfel"
    amount: unit === 'stk' ? formatNumber(scaled) : formatAmount(scaled, unit),
    name,
    // Verschachtelte Klammern der Originalzeile hinterlassen sonst Reste.
    ...(note ? { note: note.replace(/[()]/g, '').replace(/\s+/g, ' ').trim() } : {}),
  };
}
