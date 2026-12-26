import type { Ingredient, Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useI18n, type Translate } from '../../i18n';
import { nameOwner, normalizeName } from '../../lib/catalog';
import { ALL_LIST_ID } from '../../lib/lists';
import { combineUndo, offerUndo } from '../../lib/undo';
import { reassignRecipeIngredients, useRecipes } from '../../modules/recipes/api';
import { recipesUsing } from '../../modules/recipes/resolve';
import { addShoppingItems, deleteShoppingItems, reassignShoppingItems, useShoppingItems } from '../../modules/shopping/api';
import { confirm, nameList } from '../../ui/confirm';
import {
  deleteIngredients,
  deleteLabels,
  mergeIngredientsInto,
  mergeLabelsInto,
  renameLabel,
  updateIngredient,
  useIngredients,
  useLabels,
  useLists,
} from '../api';

/** Puts an item on the shopping list without an amount, which can be added in the item sheet. */
export function useAddToList(householdId: string) {
  const { t } = useI18n();
  const { me } = useReadySession();
  return ({ id, name }: WithId<Ingredient>) =>
    offerUndo(t('items.added', { name }), addShoppingItems(householdId, [{ ingredientId: id }], { type: 'manual' }, me.id));
}

/** Renaming, merging and deleting items, including what other modules store about them. */
export function useArticleActions(householdId: string) {
  const { t } = useI18n();
  const ingredients = useIngredients(householdId);
  const items = useShoppingItems(householdId);
  const recipes = useRecipes(householdId);
  // Without the complete shopping list and recipes, moving or deleting would leave references behind.
  const ready = items.loaded && recipes.loaded;

  const entriesOf = (ids: string[]) => items.data.filter((item) => ids.includes(item.ingredientId));
  const recipesOf = (ids: string[]) => new Set(ids.flatMap((id) => recipesUsing(recipes.data, id).map((r) => r.id))).size;

  function remove(targets: WithId<Ingredient>[], onDone?: () => void) {
    if (!ready || targets.length === 0) return;
    const ids = targets.map((target) => target.id);
    const entries = entriesOf(ids);
    const usedIn = recipesOf(ids);
    const single = targets.length === 1;

    function run() {
      const undoEntries = deleteShoppingItems(householdId, entries);
      const undoItems = deleteIngredients(householdId, targets);
      onDone?.();
      offerUndo(
        single ? t('undo.deleted', { name: targets[0].name }) : t('items.deleted', { count: targets.length }),
        combineUndo(undoItems, undoEntries),
      );
    }

    // Undo is enough for a single item that is not used anywhere.
    if (single && entries.length === 0 && usedIn === 0) {
      run();
      return;
    }
    confirm({
      title: single ? t('common.deleteTitle', { name: targets[0].name }) : t('items.deleteTitle', { count: targets.length }),
      text: [
        single ? '' : nameList(targets.map((target) => target.name)),
        entries.length > 0 ? t('item.entriesRemoved', { count: entries.length }) : '',
        usedIn > 0 ? t(single ? 'item.usedInRecipes' : 'items.usedInRecipes', { count: usedIn }) : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      action: t('common.delete'),
      onConfirm: run,
    });
  }

  /** Always asks: merging changes recipes and cannot be undone. */
  function merge(target: WithId<Ingredient>, sources: WithId<Ingredient>[], onDone?: () => void, reason?: string) {
    if (!ready || sources.length === 0) return;
    const ids = sources.map((source) => source.id);
    const entries = entriesOf(ids);
    const usedIn = recipesOf(ids);
    confirm({
      title: t('item.mergeTitle', { name: target.name }),
      text: [
        reason,
        t('item.mergeText', { names: nameList(sources.map((source) => source.name)), name: target.name }),
        entries.length > 0 ? t('item.mergeEntries', { count: entries.length }) : '',
        usedIn > 0 ? t('item.mergeRecipes', { count: usedIn }) : '',
        t('common.noUndo'),
      ]
        .filter(Boolean)
        .join('\n\n'),
      action: t('common.merge'),
      onConfirm: () => {
        // First move the modules' references (through their interfaces), then merge.
        reassignShoppingItems(householdId, entries, target.id);
        reassignRecipeIngredients(householdId, recipes.data, ids, target.id);
        mergeIngredientsInto(householdId, target, sources);
        onDone?.();
      },
    });
  }

  /** Returns `false` if the name belongs to another item. Then merging the two is offered instead. */
  function rename(ingredient: WithId<Ingredient>, name: string, onMerged?: () => void): boolean {
    const other = nameOwner(name, ingredients.data, ingredient.id);
    if (!other) {
      updateIngredient(householdId, ingredient.id, { name });
      return true;
    }
    merge(other, [ingredient], onMerged, t('common.nameTaken', { name, other: other.name }));
    return false;
  }

  return { ready, remove, merge, rename };
}

/** What deleting labels entails, for the confirmation. */
function consequences(t: Translate, articleCount: number, listCount: number): string {
  const places: string[] = [];
  if (articleCount > 0) places.push(t('labels.fromItems', { count: articleCount }));
  if (listCount > 0) places.push(t('labels.fromLists', { count: listCount }));
  if (places.length === 0) return t('labels.unused');
  const removed = t('labels.removedFrom', { places: places.join(t('common.and')) });
  return articleCount > 0 ? `${removed} ${t('labels.itemsKept')}` : removed;
}

/** Renaming, merging and deleting labels, including on the items and lists that have them. */
export function useLabelActions(householdId: string) {
  const { t } = useI18n();
  const labels = useLabels(householdId);
  const ingredients = useIngredients(householdId);
  const lists = useLists(householdId);
  // Only what is known here is cleaned up.
  const ready = labels.loaded && ingredients.loaded && lists.loaded;

  const articleCount = (ids: string[]) => ingredients.data.filter((i) => i.labelIds.some((id) => ids.includes(id))).length;
  // "All" contains every label anyway and does not count as a list here.
  const listCount = (ids: string[]) =>
    lists.data.filter((list) => list.id !== ALL_LIST_ID && list.labelIds.some((id) => ids.includes(id))).length;

  function remove(targets: WithId<Label>[], onDone?: () => void) {
    if (!ready || targets.length === 0) return;
    const ids = targets.map((target) => target.id);
    const single = targets.length === 1;
    confirm({
      title: single ? t('common.deleteTitle', { name: targets[0].name }) : t('labels.deleteTitle', { count: targets.length }),
      text: single
        ? consequences(t, articleCount(ids), listCount(ids))
        : [
            nameList(targets.map((target) => target.name)),
            t('labels.deleteManyText', { items: articleCount(ids), lists: listCount(ids) }),
          ].join('\n\n'),
      action: t('common.delete'),
      onConfirm: () => {
        const undo = deleteLabels(householdId, targets, ingredients.data, lists.data);
        onDone?.();
        offerUndo(single ? t('undo.deleted', { name: targets[0].name }) : t('labels.deleted', { count: targets.length }), undo);
      },
    });
  }

  function merge(target: WithId<Label>, sources: WithId<Label>[], onDone?: () => void, reason?: string) {
    if (!ready || sources.length === 0) return;
    const ids = sources.map((source) => source.id);
    confirm({
      title: t('labels.mergeTitle', { name: target.name }),
      text: [
        reason,
        t('labels.mergeText', { names: nameList(sources.map((source) => source.name)), name: target.name, items: articleCount(ids) }),
        t('common.noUndo'),
      ]
        .filter(Boolean)
        .join('\n\n'),
      action: t('common.merge'),
      onConfirm: () => {
        mergeLabelsInto(householdId, target.id, ids, ingredients.data, lists.data);
        onDone?.();
      },
    });
  }

  /** Returns `false` if another label already has the name. Then merging the two is offered instead. */
  function rename(label: WithId<Label>, name: string, onMerged?: () => void): boolean {
    const other = labels.data.find((l) => l.id !== label.id && normalizeName(l.name) === normalizeName(name));
    if (!other) {
      renameLabel(householdId, label.id, name);
      return true;
    }
    merge(other, [label], onMerged, t('labels.nameTaken', { name: other.name }));
    return false;
  }

  return { ready, remove, merge, rename };
}
