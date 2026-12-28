import { useMemo } from 'react';
import { useI18n } from '../../i18n';
import { useShoppingItems } from './api';
import { formatTotals, groupByIngredient } from './grouping';

/** What is open on the shopping list: the amounts by item, empty without one. `undefined` while loading. */
export function useOnList(householdId: string): ReadonlyMap<string, string> | undefined {
  const { language } = useI18n();
  const { data, loaded } = useShoppingItems(householdId);
  return useMemo(() => {
    if (!loaded) return undefined;
    const groups = groupByIngredient(data.filter((item) => !item.checkedAt), new Map());
    return new Map(groups.map((group) => [group.ingredientId, formatTotals(group.totals, language)]));
  }, [data, loaded, language]);
}
