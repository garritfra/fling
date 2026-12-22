import type { Ingredient, Label, ShoppingItem, Unit, WithId } from '../../../schema';
import { placement } from '../../lib/lists';
import { formatAmount, toBaseUnit, unitSortIndex } from '../../lib/units';

/**
 * Gespeichert wird ein Eintrag pro Herkunft – zusammengefasst wird nur hier, in der Anzeige.
 */
export interface ShoppingGroup {
  ingredientId: string;
  ingredient?: WithId<Ingredient>;
  name: string;
  items: WithId<ShoppingItem>[];
  /** Summe pro Dimension, z. B. [{200, 'g'}, {1, 'bund'}] */
  totals: { amount: number; unit: Unit }[];
}

/** Summen pro Dimension. Nicht umrechenbare Einheiten bleiben getrennt. */
export function sumAmounts(items: Pick<ShoppingItem, 'amount' | 'unit'>[]): { amount: number; unit: Unit }[] {
  const sums = new Map<Unit, number>();
  for (const item of items) {
    if (item.amount === undefined) continue;
    const base = toBaseUnit(item.amount, item.unit ?? 'stk');
    sums.set(base.unit, (sums.get(base.unit) ?? 0) + base.amount);
  }
  return [...sums.entries()]
    .map(([unit, amount]) => ({ amount, unit }))
    .sort((a, b) => unitSortIndex(a.unit) - unitSortIndex(b.unit));
}

/** "200 g + 1 Bund" – leer, wenn keiner der Einträge eine Menge hat. */
export function formatTotals(totals: { amount: number; unit: Unit }[]): string {
  return totals.map((t) => formatAmount(t.amount, t.unit)).join(' + ');
}

/** Pro Artikel eine Gruppe, alphabetisch. */
export function groupByIngredient(items: WithId<ShoppingItem>[], catalog: Map<string, WithId<Ingredient>>): ShoppingGroup[] {
  const byIngredient = new Map<string, WithId<ShoppingItem>[]>();
  for (const item of items) {
    const list = byIngredient.get(item.ingredientId) ?? [];
    list.push(item);
    byIngredient.set(item.ingredientId, list);
  }
  return [...byIngredient.entries()]
    .map(([ingredientId, groupItems]): ShoppingGroup => {
      const ingredient = catalog.get(ingredientId);
      return {
        ingredientId,
        ingredient,
        name: ingredient?.name ?? '…',
        items: groupItems.sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis()),
        totals: sumAmounts(groupItems),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export interface ListSection {
  labelId: string;
  title: string;
  groups: ShoppingGroup[];
}

export interface ListView {
  /** Offene Einträge je Label, in der Laufreihenfolge der Liste. Leere Abschnitte fehlen. */
  sections: ListSection[];
  /** Offene Einträge, deren Artikel kein Label hat – stehen in jeder Liste am Ende. */
  unlabeled: ShoppingGroup[];
  /** Abgehakte Einträge, die zu dieser Liste gehören. */
  done: ShoppingGroup[];
  /** Offene Artikel, die nur in anderen Listen stehen. */
  hiddenCount: number;
}

/**
 * Eine Liste ist eine Sicht auf den gemeinsamen Bedarf. `orderedLabelIds` sind ihre Labels in
 * Laufreihenfolge (siehe `listLabelIds`).
 *
 * Abgehakte Einträge bilden eigene Gruppen – so entsteht für einen bereits abgehakten Artikel,
 * der erneut gebraucht wird, automatisch eine neue offene Gruppe.
 */
export function buildListView(
  items: WithId<ShoppingItem>[],
  ingredients: WithId<Ingredient>[],
  labels: WithId<Label>[],
  orderedLabelIds: string[],
): ListView {
  const catalog = new Map(ingredients.map((i) => [i.id, i]));
  const labelNames = new Map(labels.map((label) => [label.id, label.name]));
  const existing = new Set(labelNames.keys());
  const place = (group: ShoppingGroup) => placement(group.ingredient?.labelIds ?? [], orderedLabelIds, existing);

  const byLabel = new Map<string, ShoppingGroup[]>();
  const unlabeled: ShoppingGroup[] = [];
  let hiddenCount = 0;
  for (const group of groupByIngredient(items.filter((i) => !i.checkedAt), catalog)) {
    const where = place(group);
    if (where.type === 'hidden') hiddenCount++;
    else if (where.type === 'unlabeled') unlabeled.push(group);
    else byLabel.set(where.labelId, [...(byLabel.get(where.labelId) ?? []), group]);
  }

  return {
    sections: orderedLabelIds.flatMap((labelId) => {
      const groups = byLabel.get(labelId);
      return groups ? [{ labelId, title: labelNames.get(labelId) ?? '', groups }] : [];
    }),
    unlabeled,
    done: groupByIngredient(items.filter((i) => !!i.checkedAt), catalog).filter((group) => place(group).type !== 'hidden'),
    hiddenCount,
  };
}
