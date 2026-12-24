import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, ShoppingItem, WithId } from '../../../../schema';
import { ArticleSheet, ArticleSortingRun } from '../../../catalog/ArticleSheet';
import { createIngredient, useIngredients, useLabels, useLists } from '../../../catalog/api';
import { BulkEditSheet, ChooseItemSheet } from '../../../catalog/CatalogSheets';
import { useDeviceValue } from '../../../core/deviceStorage';
import { useReadySession } from '../../../core/session';
import { useHandler } from '../../../core/useHandler';
import { useI18n } from '../../../i18n';
import { findIngredient } from '../../../lib/catalog';
import { ALL_LIST_ID, customLists, listLabelIds, placement } from '../../../lib/lists';
import { parseIngredientLine } from '../../../lib/parseIngredientLine';
import { offerUndo } from '../../../lib/undo';
import { Chip } from '../../../ui/components';
import { showToast } from '../../../ui/messages';
import { afterClosing } from '../../../ui/sheets';
import {
  Inert,
  SelectButton,
  SelectionActions,
  SelectionHeader,
  useHiddenTabBar,
  useSelection,
  type Selection,
} from '../../../ui/selection';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useRecipes } from '../../recipes/api';
import { addShoppingItems, deleteShoppingItems, reassignShoppingItems, setChecked, useShoppingItems } from '../api';
import { useUnread } from '../useUnread';
import { buildListView, formatTotals } from '../grouping';
import { AddInput } from './AddInput';
import { GroupList, rowKey, type Section } from './GroupList';
import { OpenedEntries } from './OpenedEntries';

export function ShoppingListScreen() {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { user, household, me } = useReadySession();
  const hid = household.id;
  const ingredients = useIngredients(hid);
  const labels = useLabels(hid);
  const lists = useLists(hid);
  const items = useShoppingItems(hid);
  const recipes = useRecipes(hid);

  // The device remembers which list is selected, the lists themselves belong to the household.
  const [storedListId, setListId] = useDeviceValue(`fling:list:${hid}`);
  const ownLists = useMemo(() => customLists(lists.data), [lists.data]);
  const existingListId = (id: string | null | undefined) =>
    id && ownLists.some((list) => list.id === id) ? id : ALL_LIST_ID;
  const listId = existingListId(storedListId);
  // The chips react first, the entries below follow.
  const shownStoredId = useDeferredValue(storedListId);
  const shownListId = existingListId(shownStoredId);

  /** Opened item sheet: the item, and whether it is about its open or its done entries. */
  const [opened, setOpened] = useState<{ ingredientId: string; done: boolean } | null>(null);
  /** Entries that are being moved to another item. */
  const [moving, setMoving] = useState<WithId<ShoppingItem>[] | null>(null);
  const [sorting, setSorting] = useState<string[] | null>(null);

  const orderedLabelIds = useMemo(
    () => listLabelIds(shownListId, lists.data.find((list) => list.id === shownListId), labels.data),
    [shownListId, lists.data, labels.data],
  );
  const view = useMemo(
    () => buildListView(items.data, ingredients.data, labels.data, orderedLabelIds),
    [items.data, ingredients.data, labels.data, orderedLabelIds],
  );

  const shownIds = useMemo(
    () => new Set([...view.sections.flatMap((s) => s.groups), ...view.unlabeled, ...view.done].flatMap((g) => g.items.map((item) => item.id))),
    [view],
  );
  const unread = useUnread(
    `fling:seen:${user.uid}:${hid}`,
    items.data,
    // Until the remembered list is known, the view shows all entries.
    items.loaded && !items.fromCache && shownStoredId !== undefined,
    shownIds,
    me.id,
  );

  const sections = useMemo(() => {
    const result: Section[] = view.sections.map((s) => ({ key: s.labelId, kind: 'label', title: s.title, data: s.groups }));
    if (view.unlabeled.length > 0) result.push({ key: 'unlabeled', kind: 'unlabeled', title: t('labels.none'), data: view.unlabeled });
    if (view.hiddenCount > 0) result.push({ key: 'hidden', kind: 'hidden', title: '', data: [] });
    if (view.done.length > 0) result.push({ key: 'done', kind: 'done', title: t('shopping.done'), data: view.done });
    return result;
  }, [view, t]);

  const visible = useMemo(
    () => sections.flatMap((s) => s.data.map((group) => ({ key: rowKey(group.ingredientId, s.kind === 'done'), group, done: s.kind === 'done' }))),
    [sections],
  );
  const visibleKeys = useMemo(() => [...new Set(visible.map((row) => row.key))], [visible]);
  // By entry and not by what is visible: switching to another list keeps the selection.
  const existingKeys = useMemo(
    () => (items.loaded ? new Set(items.data.map((item) => rowKey(item.ingredientId, !!item.checkedAt))) : undefined),
    [items.loaded, items.data],
  );
  const selection = useSelection(existingKeys);
  useHiddenTabBar(selection.active);
  const selectedItems = useMemo(() => {
    const keys = new Set(selection.ids);
    return items.data.filter((item) => keys.has(rowKey(item.ingredientId, !!item.checkedAt)));
  }, [items.data, selection.ids]);

  const openedGroup = opened
    ? [...view.sections.flatMap((s) => s.groups), ...view.unlabeled, ...view.done].find(
        (group) => group.ingredientId === opened.ingredientId && group.items.some((item) => !!item.checkedAt === opened.done),
      )
    : undefined;

  const editList = (id: string) => router.push({ pathname: '/list/[id]', params: { id } });

  // Keeps its identity when the entries change, otherwise every row would render again.
  const check = useHandler((ingredientId: string, checked: boolean) => {
    const group = items.data.filter((item) => item.ingredientId === ingredientId && !item.checkedAt === checked);
    setChecked(hid, group, checked, me.id);
  });
  const open = useCallback((ingredientId: string, done: boolean) => setOpened({ ingredientId, done }), []);
  const remove = useCallback(
    (entries: WithId<ShoppingItem>[], name?: string) => {
      const undo = deleteShoppingItems(hid, entries);
      const count = new Set(entries.map((entry) => entry.ingredientId)).size;
      offerUndo(name ? t('undo.removed', { name }) : t('shopping.removed', { count }), undo);
    },
    [hid, t],
  );
  const clear = useCallback((done: WithId<ShoppingItem>[]) => remove(done), [remove]);

  /** From the item sheet: checks the opened entries off, or puts them back on the list. */
  function checkOpened(entries: WithId<ShoppingItem>[], checked: boolean) {
    setOpened(null);
    setChecked(hid, entries, checked, me.id);
    offerUndo(t(checked ? 'shopping.checked' : 'shopping.unchecked', { count: 1 }), () => setChecked(hid, entries, !checked, me.id));
  }
  const showAll = useCallback(() => setListId(ALL_LIST_ID), [setListId]);

  /** `picked` is the suggestion that was tapped. Returns `false` if there is nothing to add. */
  function add(text: string, picked?: WithId<Ingredient>): boolean {
    const parsed = parseIngredientLine(text);
    if (!parsed.name) return false;
    const match = picked ?? findIngredient(parsed.name, ingredients.data);
    // New items are created without asking and without a label, so they appear under "No label".
    const ingredientId = match?.id ?? createIngredient(hid, parsed.name);
    addShoppingItems(hid, [{ ingredientId, amount: parsed.amount, unit: parsed.unit }], { type: 'manual' }, me.id);

    // If the item only has labels of other lists, it does not appear here. Nobody should have to search for it.
    const existing = new Set(labels.data.map((label) => label.id));
    if (match && placement(match.labelIds, orderedLabelIds, existing).type === 'hidden') {
      showToast(t('shopping.addedElsewhere', { name: match.name }));
    }
    return true;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Header selection={selection} visible={visibleKeys} canSelect={items.data.length > 0} />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.listBar}
        contentContainerStyle={styles.listBarContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* A long press opens the list for editing. */}
        <Chip
          label={t('list.all')}
          selected={listId === ALL_LIST_ID}
          onPress={() => setListId(ALL_LIST_ID)}
          onLongPress={() => editList(ALL_LIST_ID)}
        />
        {ownLists.map((list) => (
          <Chip
            key={list.id}
            label={list.name}
            selected={list.id === listId}
            onPress={() => setListId(list.id)}
            onLongPress={() => editList(list.id)}
          />
        ))}
        <Pressable
          style={styles.editLists}
          hitSlop={8}
          accessibilityLabel={t('shopping.editLists')}
          onPress={() => router.push('/lists')}
        >
          <Ionicons name="options-outline" size={18} color={colors.primary} />
          <Text style={styles.editListsText}>{t('nav.lists')}</Text>
        </Pressable>
      </ScrollView>

      <Inert when={selection.active} style={styles.inputRow}>
        <AddInput catalog={ingredients.data} onAdd={add} />
      </Inert>

      {/* Only show once the remembered list is known, otherwise the view jumps on start. */}
      {shownStoredId !== undefined && (
        <GroupList
          sections={sections}
          hiddenCount={view.hiddenCount}
          loaded={items.loaded}
          unread={unread}
          onCheck={check}
          onOpen={open}
          onShowAll={showAll}
          onSort={setSorting}
          onClear={clear}
          selected={selection.ids}
          onToggle={selection.toggle}
          onStartSelection={selection.start}
        />
      )}

      <EntrySelection selection={selection} items={selectedItems} ingredients={ingredients.data} onRemove={remove} />

      {moving && (
        <ChooseItemSheet
          householdId={hid}
          title={t('shopping.changeItem')}
          hint={t('shopping.changeItemHint')}
          exclude={moving[0].ingredientId}
          onChoose={(ingredient) => {
            setMoving(null);
            offerUndo(t('shopping.itemChanged', { name: ingredient.name }), reassignShoppingItems(hid, moving, ingredient.id));
          }}
          onClose={() => setMoving(null)}
        />
      )}

      {opened && (
        <ArticleSheet
          householdId={hid}
          ingredientId={opened.ingredientId}
          onClose={() => setOpened(null)}
          // Without entries, e.g. after someone else removed them, the sheet is only about the item.
          {...(openedGroup && {
            summary: formatTotals(openedGroup.totals),
            doneTitle: t(opened.done ? 'shopping.uncheck' : 'shopping.check'),
            onDone: () => checkOpened(openedGroup.items, !opened.done),
            actions: [
              {
                title: t('shopping.changeItem'),
                detail: t('shopping.changeItemDetail'),
                icon: 'swap-horizontal-outline',
                onPress: () => {
                  setOpened(null);
                  afterClosing(() => setMoving(openedGroup.items));
                },
              },
              {
                title: t('shopping.removeFromList'),
                icon: 'trash-outline',
                danger: true,
                onPress: () => {
                  setOpened(null);
                  remove(openedGroup.items, openedGroup.name);
                },
              },
            ],
          })}
        >
          {openedGroup && (
            <OpenedEntries
              group={openedGroup}
              done={opened.done}
              recipes={recipes.data}
              onClose={() => setOpened(null)}
              onRemove={remove}
            />
          )}
        </ArticleSheet>
      )}

      {sorting && <ArticleSortingRun householdId={hid} ingredientIds={sorting} onClose={() => setSorting(null)} />}
    </SafeAreaView>
  );
}

function Header({ selection, visible, canSelect }: { selection: Selection; visible: string[]; canSelect: boolean }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { households, household } = useReadySession();
  return (
    <View style={[styles.header, households.length > 1 && styles.tall]}>
      {selection.active ? (
        <SelectionHeader selection={selection} visible={visible} />
      ) : (
        <>
          <View style={styles.titles}>
            <Text style={styles.title}>{t('shopping.title')}</Text>
            {households.length > 1 && (
              <Text style={styles.household} numberOfLines={1}>
                {household.name}
              </Text>
            )}
          </View>
          {canSelect && <SelectButton onPress={() => selection.start()} />}
        </>
      )}
    </View>
  );
}

/** What can be done with the selected entries. */
function EntrySelection({
  selection,
  items,
  ingredients,
  onRemove,
}: {
  selection: Selection;
  items: WithId<ShoppingItem>[];
  ingredients: WithId<Ingredient>[];
  onRemove: (entries: WithId<ShoppingItem>[]) => void;
}) {
  const { t } = useI18n();
  const { household, me } = useReadySession();
  const hid = household.id;
  const [editing, setEditing] = useState(false);
  const selectedIngredients = ingredients.filter((i) => items.some((item) => item.ingredientId === i.id));
  const allDone = items.length > 0 && items.every((item) => item.checkedAt);

  function checkSelected() {
    const checked = !allDone;
    const entries = items.filter((item) => !item.checkedAt === checked);
    setChecked(hid, entries, checked, me.id);
    selection.stop();
    const count = new Set(entries.map((entry) => entry.ingredientId)).size;
    offerUndo(t(checked ? 'shopping.checked' : 'shopping.unchecked', { count }), () => setChecked(hid, entries, !checked, me.id));
  }

  return (
    <>
      {selection.active && (
        <SelectionActions
          actions={[
            {
              title: allDone ? t('shopping.uncheck') : t('shopping.check'),
              icon: allDone ? 'arrow-undo-outline' : 'checkmark-circle-outline',
              disabled: items.length === 0,
              onPress: checkSelected,
            },
            {
              title: t('nav.labels'),
              icon: 'pricetags-outline',
              disabled: selectedIngredients.length === 0,
              onPress: () => setEditing(true),
            },
            {
              title: t('common.remove'),
              icon: 'trash-outline',
              danger: true,
              disabled: items.length === 0,
              onPress: () => {
                selection.stop();
                onRemove(items);
              },
            },
          ]}
        />
      )}
      {editing && (
        <BulkEditSheet
          householdId={hid}
          ingredients={selectedIngredients}
          onClose={() => setEditing(false)}
          onApplied={() => {
            setEditing(false);
            selection.stop();
          }}
        />
      )}
    </>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: spacing.l, paddingTop: spacing.m },
  titles: { flex: 1 },
  // Same height as with the household's name, so that the rows do not move when selecting.
  tall: { minHeight: 71 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  household: { fontSize: 15, color: colors.muted },
  // Do not shrink: otherwise a long list squeezes the chips.
  listBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.m },
  listBarContent: { paddingHorizontal: spacing.l, gap: spacing.s, alignItems: 'center' },
  editLists: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.s,
  },
  editListsText: { color: colors.primary, fontWeight: '600' },
  inputRow: { padding: spacing.l },
}));
