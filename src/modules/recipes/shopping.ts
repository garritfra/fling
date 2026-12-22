import type { Ingredient, Recipe, ShoppingItem, Unit, WithId } from '../../../schema';
import { formatTotals, sumAmounts } from '../shopping/grouping';
import { normalizeName } from '../../lib/catalog';
import { isPortionWord, parseRecipeLine } from './ingredientLine';
import { resolveIngredient } from './resolve';
import { scaleFactor } from './scaling';

/**
 * Übernahme eines Rezepts auf die Einkaufsliste: Mengen skalieren, pro Zutat zusammenfassen und
 * auf das bringen, was man im Laden braucht. Was Vorrat ist, wird nur markiert – ob es trotzdem
 * auf die Liste kommt, entscheidet der Prüfschritt.
 */
export interface ShoppingCandidate {
  /** Eindeutig innerhalb des Rezepts. */
  key: string;
  /** Fehlt, wenn es den Artikel nicht mehr gibt: Er wird beim Übernehmen unter `name` neu angelegt. */
  ingredientId?: string;
  name: string;
  /** In Basiseinheit; fehlt, wenn die Menge beim Einkaufen nichts sagt ("2 EL Öl", "1 Prise Salz"). */
  amount?: number;
  unit?: Unit;
  pantryStaple: boolean;
}

/** Einheiten, die man ganz kauft. */
const WHOLE_UNITS: Unit[] = ['stk', 'bund', 'dose', 'packung'];
/** Küchenmaße sagen im Laden nichts. */
const KITCHEN_UNITS: Unit[] = ['el', 'tl', 'prise'];

function shoppingAmount(
  entry: Recipe['ext']['ingredients'][number],
  factor: number,
): { amount: number; unit: Unit } | undefined {
  if (entry.amount === undefined) return undefined;
  const unit = entry.unit ?? 'stk';
  if (KITCHEN_UNITS.includes(unit)) return undefined;
  if (unit === 'stk') {
    // "2 Zehen Knoblauch", "2 Knoblauchzehen": eine Kleinstmenge, gekauft wird die Zutat.
    const { countWord, name } = parseRecipeLine(entry.raw);
    if (isPortionWord(countWord) || /zehen?$/i.test(name)) return undefined;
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
    const key = `${ingredient?.id ?? `neu:${normalizeName(name)}`}:${scaled?.unit ?? ''}`;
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
    // Halbe Eier gibt es nicht; Gramm und Milliliter auf ganze Zahlen.
    return { ...candidate, amount: whole ? Math.ceil(candidate.amount - 1e-9) : Math.max(1, Math.round(candidate.amount)) };
  });
}

/**
 * Vermerk im Prüfschritt für Artikel, die schon offen (nicht abgehakt) auf der Einkaufsliste
 * stehen: "schon auf der Liste: 500 g" – ohne Menge, wenn keiner der offenen Einträge eine hat.
 * Schlüssel ist die `ingredientId`.
 */
export function alreadyOnList(
  items: Pick<ShoppingItem, 'ingredientId' | 'amount' | 'unit' | 'checkedAt'>[],
): Map<string, string> {
  const open = new Map<string, Pick<ShoppingItem, 'amount' | 'unit'>[]>();
  for (const item of items) {
    if (item.checkedAt) continue;
    open.set(item.ingredientId, [...(open.get(item.ingredientId) ?? []), item]);
  }
  return new Map(
    [...open].map(([ingredientId, entries]) => {
      const totals = formatTotals(sumAmounts(entries));
      return [ingredientId, totals ? `schon auf der Liste: ${totals}` : 'schon auf der Liste'];
    }),
  );
}
