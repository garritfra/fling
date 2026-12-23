import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, SectionList, Text, ToastAndroid, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, ShoppingItem, ShoppingSource, Unit, WithId } from '../../../../schema';
import { ArticleSheet, ArticleSortingRun } from '../../../catalog/ArticleSheet';
import { createIngredient, useIngredients, useLabels, useLists } from '../../../catalog/api';
import { useDeviceValue } from '../../../core/deviceStorage';
import { useReadySession } from '../../../core/session';
import { useInstant } from '../../../core/useInstant';
import { useI18n } from '../../../i18n';
import { findIngredient, suggestIngredients } from '../../../lib/catalog';
import { ALL_LIST_ID, customLists, listLabelIds, placement } from '../../../lib/lists';
import { parseAmount, parseIngredientLine } from '../../../lib/parseIngredientLine';
import { formatAmount } from '../../../lib/units';
import { Chip, CommitInput, Input, Section as FormSection } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useRecipes } from '../../recipes/api';
import { addShoppingItems, deleteShoppingItems, setChecked, setShoppingItemAmount, useShoppingItems } from '../api';
import { buildListView, formatTotals, type ShoppingGroup } from '../grouping';

interface Section {
  key: string;
  kind: 'label' | 'unlabeled' | 'hidden' | 'done';
  title: string;
  data: ShoppingGroup[];
}

export function ShoppingListScreen() {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { households, household, me, people } = useReadySession();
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
  const [sorting, setSorting] = useState<string[] | null>(null);

  const orderedLabelIds = useMemo(
    () => listLabelIds(shownListId, lists.data.find((list) => list.id === shownListId), labels.data),
    [shownListId, lists.data, labels.data],
  );
  const view = useMemo(
    () => buildListView(items.data, ingredients.data, labels.data, orderedLabelIds),
    [items.data, ingredients.data, labels.data, orderedLabelIds],
  );

  const sections = useMemo(() => {
    const result: Section[] = view.sections.map((s) => ({ key: s.labelId, kind: 'label', title: s.title, data: s.groups }));
    if (view.unlabeled.length > 0) result.push({ key: 'unlabeled', kind: 'unlabeled', title: t('labels.none'), data: view.unlabeled });
    if (view.hiddenCount > 0) result.push({ key: 'hidden', kind: 'hidden', title: '', data: [] });
    if (view.done.length > 0) result.push({ key: 'done', kind: 'done', title: t('shopping.done'), data: view.done });
    return result;
  }, [view, t]);

  const openedGroup = opened
    ? [...view.sections.flatMap((s) => s.groups), ...view.unlabeled, ...view.done].find(
        (group) => group.ingredientId === opened.ingredientId && group.items.some((item) => !!item.checkedAt === opened.done),
      )
    : undefined;

  const personName = (personId: string) => people.find((p) => p.id === personId)?.displayName ?? t('shopping.unknownPerson');

  function sourceLabel(source: ShoppingSource): string {
    if (source.type === 'manual') return t('shopping.manual');
    if (source.type === 'mealPlan') return t('shopping.mealPlan');
    return recipes.data.find((r) => r.id === source.recipeId)?.name ?? t('nav.recipe');
  }

  const editList = (id: string) => router.push({ pathname: '/list/[id]', params: { id } });

  const itemsData = items.data;
  const personId = me.id;
  const check = useCallback(
    (ingredientId: string, checked: boolean) => {
      const group = itemsData.filter((item) => item.ingredientId === ingredientId && !item.checkedAt === checked);
      setChecked(hid, group, checked, personId);
    },
    [hid, itemsData, personId],
  );
  const open = useCallback((ingredientId: string, done: boolean) => setOpened({ ingredientId, done }), []);
  const clear = useCallback((done: WithId<ShoppingItem>[]) => deleteShoppingItems(hid, done), [hid]);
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
    if (match && placement(match.labelIds, orderedLabelIds, existing).type === 'hidden' && Platform.OS === 'android') {
      ToastAndroid.show(t('shopping.addedElsewhere', { name: match.name }), ToastAndroid.SHORT);
    }
    return true;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('shopping.title')}</Text>
        {households.length > 1 && (
          <Text style={styles.household} numberOfLines={1}>
            {household.name}
          </Text>
        )}
      </View>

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

      <View style={styles.inputRow}>
        <AddInput catalog={ingredients.data} onAdd={add} />
      </View>

      {/* Only show once the remembered list is known, otherwise the view jumps on start. */}
      {shownStoredId !== undefined && (
        <GroupList
          sections={sections}
          hiddenCount={view.hiddenCount}
          loaded={items.loaded}
          onCheck={check}
          onOpen={open}
          onShowAll={showAll}
          onSort={setSorting}
          onClear={clear}
        />
      )}

      {opened && (
        <ArticleSheet householdId={hid} ingredientId={opened.ingredientId} onClose={() => setOpened(null)}>
          {openedGroup && (
            <FormSection title={opened.done ? t('shopping.done') : t('shopping.onList')}>
              {openedGroup.items.map((item) => {
                const recipeId = item.source.type === 'manual' ? undefined : item.source.recipeId;
                const recipeExists = recipes.data.some((r) => r.id === recipeId);
                return (
                  <EntryRow
                    key={item.id}
                    item={item}
                    detail={`${sourceLabel(item.source)} · ${personName(item.createdBy)}`}
                    onChangeAmount={(amount, unit) => setShoppingItemAmount(hid, item.id, amount, unit)}
                    onOpenRecipe={
                      recipeId && recipeExists
                        ? () => {
                            setOpened(null);
                            router.push({ pathname: '/recipe/[id]', params: { id: recipeId } });
                          }
                        : undefined
                    }
                    onDelete={() => deleteShoppingItems(hid, [item])}
                  />
                );
              })}
            </FormSection>
          )}
        </ArticleSheet>
      )}

      {sorting && <ArticleSortingRun householdId={hid} ingredientIds={sorting} onClose={() => setSorting(null)} />}
    </SafeAreaView>
  );
}

/**
 * Keeps the text to itself, so that typing does not render the whole list. While typing, it suggests
 * items of the household. Tapping one adds it with the amount typed so far.
 */
function AddInput({
  catalog,
  onAdd,
}: {
  catalog: WithId<Ingredient>[];
  onAdd: (text: string, picked?: WithId<Ingredient>) => boolean;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [text, setText] = useState('');
  const { name, amount, unit } = useMemo(() => parseIngredientLine(text), [text]);
  const suggestions = useMemo(() => suggestIngredients(name, catalog), [name, catalog]);

  function submit(picked?: WithId<Ingredient>) {
    if (onAdd(text, picked)) setText('');
  }

  return (
    <>
      <Input
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder={t('shopping.placeholder')}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => submit()}
      />
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((ingredient) => (
            <Pressable
              key={ingredient.id}
              style={styles.suggestion}
              accessibilityRole="button"
              accessibilityLabel={t('shopping.addSuggestion', { name: ingredient.name })}
              onPress={() => submit(ingredient)}
            >
              <Ionicons name="add" size={20} color={colors.primary} />
              <Text style={styles.suggestionName} numberOfLines={1}>
                {ingredient.name}
              </Text>
              {amount !== undefined && (
                <Text style={styles.amount}>{formatAmount(amount, unit ?? 'stk', language)}</Text>
              )}
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}

/** Memoized so that the chips and the input do not have to wait for the list. */
const GroupList = memo(function GroupList({
  sections,
  hiddenCount,
  loaded,
  onCheck,
  onOpen,
  onShowAll,
  onSort,
  onClear,
}: {
  sections: Section[];
  hiddenCount: number;
  loaded: boolean;
  onCheck: (ingredientId: string, checked: boolean) => void;
  onOpen: (ingredientId: string, done: boolean) => void;
  onShowAll: () => void;
  onSort: (ingredientIds: string[]) => void;
  onClear: (done: WithId<ShoppingItem>[]) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <SectionList
      sections={sections}
      keyExtractor={(group) => group.ingredientId}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={loaded ? <Text style={styles.empty}>{t('shopping.empty')}</Text> : undefined}
      renderSectionHeader={({ section }) => {
        if (section.kind === 'hidden') {
          return (
            <Pressable style={styles.hidden} onPress={onShowAll}>
              <Text style={styles.hiddenText}>{t('shopping.hidden', { count: hiddenCount })}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          );
        }
        return (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.kind === 'unlabeled' && (
              <Pressable hitSlop={8} onPress={() => onSort(section.data.flatMap((g) => g.ingredient?.id ?? []))}>
                <Text style={styles.action}>{t('items.sort')}</Text>
              </Pressable>
            )}
            {section.kind === 'done' && (
              <Pressable hitSlop={8} onPress={() => onClear(section.data.flatMap((g) => g.items))}>
                <Text style={styles.action}>{t('shopping.clearDone')}</Text>
              </Pressable>
            )}
          </View>
        );
      }}
      renderItem={({ item: group, section }) => (
        <GroupRow
          ingredientId={group.ingredientId}
          name={group.name}
          amount={formatTotals(group.totals, language)}
          done={section.kind === 'done'}
          onCheck={onCheck}
          onOpen={onOpen}
        />
      )}
    />
  );
});

/** Memoized with plain values: only rows that show something new render again. */
const GroupRow = memo(function GroupRow({
  ingredientId,
  name,
  amount,
  done,
  onCheck,
  onOpen,
}: {
  ingredientId: string;
  name: string;
  amount: string;
  done: boolean;
  onCheck: (ingredientId: string, checked: boolean) => void;
  onOpen: (ingredientId: string, done: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  // The check mark reacts to the tap itself. The row moves to its new section once the change is stored.
  const [checked, setCheckedNow] = useInstant(done);
  return (
    <View style={styles.row}>
      <Pressable
        hitSlop={8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => {
          // Still on its way: a second tap would act on entries that are about to change.
          if (checked !== done) return;
          setCheckedNow(!checked);
          onCheck(ingredientId, !checked);
        }}
      >
        <Ionicons
          name={checked ? 'checkmark-circle' : 'ellipse-outline'}
          size={26}
          color={checked ? colors.muted : colors.primary}
        />
      </Pressable>
      <Pressable style={styles.rowText} onPress={() => onOpen(ingredientId, done)}>
        <Text style={[styles.name, checked && styles.doneText]}>{name}</Text>
        <Text style={styles.amount}>{amount}</Text>
      </Pressable>
    </View>
  );
});

/** An entry of the item: editable amount, source (a link for recipes), delete. */
function EntryRow({
  item,
  detail,
  onChangeAmount,
  onOpenRecipe,
  onDelete,
}: {
  item: WithId<ShoppingItem>;
  detail: string;
  onChangeAmount: (amount?: number, unit?: Unit) => void;
  onOpenRecipe?: () => void;
  onDelete: () => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const stored = item.amount !== undefined ? formatAmount(item.amount, item.unit ?? 'stk', language) : '';

  function commit(text: string) {
    const parsed = parseAmount(text);
    // Not readable: the field shows the stored value again.
    if (!parsed) return false;
    if (parsed.amount !== item.amount || parsed.unit !== item.unit) onChangeAmount(parsed.amount, parsed.unit);
  }

  return (
    <View style={styles.source}>
      <CommitInput
        style={styles.entryAmount}
        value={stored}
        onCommit={commit}
        allowEmpty
        placeholder={t('shopping.amount')}
        accessibilityLabel={t('shopping.amountOf')}
      />
      <Text style={[styles.sourceText, onOpenRecipe && styles.sourceLink]} onPress={onOpenRecipe}>
        {detail}
      </Text>
      <Pressable hitSlop={8} onPress={onDelete} accessibilityLabel={t('shopping.deleteEntry')}>
        <Ionicons name="trash-outline" size={18} color={colors.danger} />
      </Pressable>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.l, paddingTop: spacing.m },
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
  input: { fontSize: 17 },
  suggestions: { marginTop: spacing.xs, backgroundColor: colors.surface, borderRadius: 10 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  suggestionName: { flex: 1, fontSize: 17, color: colors.text },
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.l,
    marginBottom: spacing.s,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  action: { color: colors.primary, fontWeight: '600' },
  hidden: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.l,
    paddingVertical: spacing.s,
  },
  hiddenText: { color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  rowText: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 17, color: colors.text, flexShrink: 1 },
  doneText: { color: colors.muted, textDecorationLine: 'line-through' },
  amount: { fontSize: 15, color: colors.muted, marginLeft: spacing.s },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  entryAmount: { width: 104, paddingVertical: spacing.s },
  sourceText: { flex: 1, color: colors.text },
  sourceLink: { color: colors.primary },
}));
