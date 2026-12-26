import type { Ingredient, Label, ShoppingItem, Unit, WithId } from '../../../schema';
import { compareText, currentLanguage, type Language } from '../../i18n/core';
import { placement } from '../../lib/lists';
import { formatAmount, toBaseUnit, unitSortIndex } from '../../lib/units';

/**
 * One entry is stored per source. They are only combined here, for display.
 */
export interface ShoppingGroup {
  ingredientId: string;
  ingredient?: WithId<Ingredient>;
  name: string;
  items: WithId<ShoppingItem>[];
  /** Sum per dimension, e.g. [{200, 'g'}, {1, 'bund'}] */
  totals: { amount: number; unit: Unit }[];
}

/** Sums per dimension. Units that cannot be converted stay separate. */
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

/** "200 g + 1 bunch", empty if none of the entries has an amount. */
export function formatTotals(
  totals: { amount: number; unit: Unit }[],
  language: Language = currentLanguage(),
): string {
  return totals.map(({ amount, unit }) => formatAmount(amount, unit, language)).join(' + ');
}

/** For a message: one line per item, "2 l Milk". Fling can read the lines again. */
export function groupsAsText(groups: ShoppingGroup[], language: Language = currentLanguage()): string {
  return groups.map(({ name, totals }) => `${formatTotals(totals, language)} ${name}`.trim()).join('\n');
}

/** One group per item, alphabetically. */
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
    .sort((a, b) => compareText(a.name, b.name));
}

export interface ListSection {
  labelId: string;
  title: string;
  groups: ShoppingGroup[];
}

export interface ListView {
  /** Open entries per label, in the walking order of the list. Empty sections are left out. */
  sections: ListSection[];
  /** Open entries whose item fits no label. They appear at the end of every list. */
  other: ShoppingGroup[];
  /** Open entries whose item still has to be sorted. They come after `other`. */
  unlabeled: ShoppingGroup[];
  /** Checked entries that belong to this list. */
  done: ShoppingGroup[];
  /** Open items that only appear in other lists. */
  hiddenCount: number;
}

/**
 * A list is a view of everything the household needs. `orderedLabelIds` are its labels in walking
 * order (see `listLabelIds`).
 *
 * Checked entries form their own groups, so an item that was already checked and is needed again
 * automatically gets a new open group.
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
  const place = (group: ShoppingGroup) => placement(group.ingredient, orderedLabelIds, existing);

  const byLabel = new Map<string, ShoppingGroup[]>();
  const other: ShoppingGroup[] = [];
  const unlabeled: ShoppingGroup[] = [];
  let hiddenCount = 0;
  for (const group of groupByIngredient(items.filter((i) => !i.checkedAt), catalog)) {
    const where = place(group);
    if (where.type === 'hidden') hiddenCount++;
    else if (where.type === 'other') other.push(group);
    else if (where.type === 'unlabeled') unlabeled.push(group);
    else byLabel.set(where.labelId, [...(byLabel.get(where.labelId) ?? []), group]);
  }

  return {
    sections: orderedLabelIds.flatMap((labelId) => {
      const groups = byLabel.get(labelId);
      return groups ? [{ labelId, title: labelNames.get(labelId) ?? '', groups }] : [];
    }),
    other,
    unlabeled,
    done: groupByIngredient(items.filter((i) => !!i.checkedAt), catalog).filter((group) => place(group).type !== 'hidden'),
    hiddenCount,
  };
}
