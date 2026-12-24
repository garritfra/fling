import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { compareText, useI18n, type Translate } from '../../i18n';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { labelsInDefaultOrder } from '../../lib/lists';
import { Button, Chip, Input } from '../../ui/components';
import { afterClosing } from '../../ui/sheets';
import {
  SelectButton,
  SelectionActions,
  SelectionHeader,
  SelectionMark,
  useHiddenTabBar,
  useSelection,
  type Selection,
} from '../../ui/selection';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { useArticleActions } from '../actions';
import { ArticleSheet, ArticleSortingRun } from '../ArticleSheet';
import { BulkEditSheet, KeepSheet } from '../CatalogSheets';
import { createIngredient, useIngredients, useLabels, useLists } from '../api';

type Filter = { type: 'all' } | { type: 'unlabeled' } | { type: 'label'; labelId: string };

const ALL: Filter = { type: 'all' };

interface Article {
  ingredient: WithId<Ingredient>;
  /** Only labels that still exist, in the order of the list "All". */
  labels: WithId<Label>[];
}

function labelText(t: Translate, article: Article): string {
  return article.labels.length > 0 ? article.labels.map((label) => label.name).join(' · ') : t('labels.none');
}

/** Matches by name and aliases; `query` is already normalized. */
function matchesQuery(ingredient: Ingredient, query: string): boolean {
  return [ingredient.nameNormalized, ...ingredient.aliases].some((name) => name.includes(query));
}

function inFilter(article: Article, filter: Filter): boolean {
  if (filter.type === 'all') return true;
  if (filter.type === 'unlabeled') return article.labels.length === 0;
  return article.labels.some((label) => label.id === filter.labelId);
}

/** `undefined` for "All". */
function filterName(t: Translate, filter: Filter, labels: WithId<Label>[]): string | undefined {
  if (filter.type === 'all') return undefined;
  if (filter.type === 'unlabeled') return t('labels.none');
  return labels.find((label) => label.id === filter.labelId)?.name;
}

/** Why no item is visible, and what to do about it. Empty while there are some. */
function emptyText(
  t: Translate,
  { total, found, visible, query, canCreate, filterName }: {
    total: number;
    found: number;
    visible: number;
    query: string;
    canCreate: boolean;
    filterName?: string;
  },
): string {
  if (visible > 0) return '';
  if (total === 0) return t('items.empty');
  if (!query) return t('items.emptyLabel', { name: filterName ?? '' });
  if (filterName && found > 0) return t('items.matchesInAll', { name: filterName });
  return canCreate ? t('items.canCreate') : t('common.noMatches');
}

/** All items by name, with their labels in the order of the list "All". */
function useArticles(householdId: string) {
  const { language } = useI18n();
  const ingredients = useIngredients(householdId);
  const labels = useLabels(householdId);
  const lists = useLists(householdId);

  // Without labels and lists, everything would briefly look unlabeled.
  const loaded = ingredients.loaded && labels.loaded && lists.loaded;

  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  const articles = useMemo(
    () =>
      [...ingredients.data]
        .sort((a, b) => compareText(a.name, b.name, language))
        .map((ingredient): Article => ({
          ingredient,
          labels: orderedLabels.filter((label) => ingredient.labelIds.includes(label.id)),
        })),
    [ingredients.data, orderedLabels, language],
  );

  return { ingredients, orderedLabels, articles, loaded };
}

/** The selected filter. Falls back to "All" once it is gone (label deleted, everything sorted). */
function useFilter(labels: WithId<Label>[], unlabeledCount: number, loaded: boolean): [Filter, (filter: Filter) => void] {
  const [filter, setFilter] = useState<Filter>(ALL);
  // Filter preselected from elsewhere (e.g. label management). `at` tells apart two visits with the same label.
  const params = useLocalSearchParams<{ label?: string; at?: string }>();
  const request = params.label ? `${params.label}:${params.at ?? ''}` : null;
  const [applied, setApplied] = useState<string | null>(null);
  if (request && request !== applied) {
    setApplied(request);
    setFilter({ type: 'label', labelId: params.label as string });
  }

  const gone =
    (filter.type === 'label' && !labels.some((label) => label.id === filter.labelId)) ||
    (filter.type === 'unlabeled' && unlabeledCount === 0);
  if (loaded && gone) setFilter(ALL);
  return [gone ? ALL : filter, setFilter];
}

/** The catalog: all items of the household, filtered by label. Editing happens in the item sheet. */
export function ArticlesScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { household } = useReadySession();
  const hid = household.id;
  const { ingredients, orderedLabels, articles, loaded } = useArticles(hid);

  const [text, setText] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  /** Items of the current sorting run; `null` means no run. */
  const [sortingIds, setSortingIds] = useState<string[] | null>(null);

  const existing = useMemo(
    () => (ingredients.loaded ? new Set(ingredients.data.map((i) => i.id)) : undefined),
    [ingredients.loaded, ingredients.data],
  );
  const selection = useSelection(existing);
  useHiddenTabBar(selection.active);

  const unlabeledCount = useMemo(() => articles.filter((article) => article.labels.length === 0).length, [articles]);
  const [selected, setFilter] = useFilter(orderedLabels, unlabeledCount, loaded);

  // The input and the chips react first, the list below follows.
  const searchText = useDeferredValue(text);
  const active = useDeferredValue(selected);

  const query = normalizeName(searchText);
  // The same matching as when adding to the shopping list: whatever it finds is not created twice.
  const match = useMemo(() => findIngredient(searchText, ingredients.data), [searchText, ingredients.data]);
  const canCreate = ingredients.loaded && query !== '' && !match;

  // A singular/plural match ("onions" → "onion") does not contain the input literally but belongs here.
  const found = useMemo(
    () =>
      articles.filter(
        ({ ingredient }) => !query || ingredient.id === match?.id || matchesQuery(ingredient, query),
      ),
    [articles, query, match?.id],
  );
  const visible = useMemo(() => found.filter((article) => inFilter(article, active)), [found, active]);
  const visibleIds = useMemo(() => visible.map((article) => article.ingredient.id), [visible]);
  const chosen = useMemo(() => {
    const ids = new Set(selection.ids);
    return articles.map((article) => article.ingredient).filter((i) => ids.has(i.id));
  }, [articles, selection.ids]);
  const open = articles.find((article) => article.ingredient.id === openId);

  const openArticle = useCallback((id: string) => {
    Keyboard.dismiss();
    setOpenId(id);
  }, []);

  function create() {
    const id = createIngredient(hid, searchText);
    setText('');
    openArticle(id);
  }

  const noItemsText = emptyText(t, {
    total: articles.length,
    found: found.length,
    visible: visible.length,
    query,
    canCreate,
    filterName: filterName(t, active, orderedLabels),
  });

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Header selection={selection} visible={visibleIds} canSelect={articles.length > 0} />

      <Search
        text={text}
        onChange={setText}
        newName={canCreate && !selection.active ? searchText.trim() : undefined}
        onCreate={create}
      />

      {loaded && (
        <>
          <FilterBar labels={orderedLabels} unlabeledCount={unlabeledCount} selected={selected} onSelect={setFilter} />

          {active.type === 'unlabeled' && visible.length > 0 && !selection.active && (
            <View style={styles.sorting}>
              <Button title={t('items.sort')} onPress={() => setSortingIds(visible.map((article) => article.ingredient.id))} />
            </View>
          )}

          <ArticleList
            articles={visible}
            emptyText={noItemsText}
            selected={selection.ids}
            onPress={selection.active ? selection.toggle : openArticle}
            onLongPress={selection.active ? selection.toggle : selection.start}
          />
        </>
      )}

      <ArticleSelection householdId={hid} selection={selection} chosen={chosen} />

      {/* Only open once the item is there: one that was just created arrives with the next snapshot. */}
      {open && <ArticleSheet householdId={hid} ingredientId={open.ingredient.id} onClose={() => setOpenId(null)} />}

      {sortingIds && <ArticleSortingRun householdId={hid} ingredientIds={sortingIds} onClose={() => setSortingIds(null)} />}
    </SafeAreaView>
  );
}

function Header({ selection, visible, canSelect }: { selection: Selection; visible: string[]; canSelect: boolean }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.header}>
      {selection.active ? (
        <SelectionHeader selection={selection} visible={visible} />
      ) : (
        <>
          <Text style={styles.title}>{t('nav.articles')}</Text>
          {canSelect && <SelectButton onPress={() => selection.start()} />}
          <Pressable
            style={styles.icon}
            accessibilityRole="button"
            accessibilityLabel={t('labels.manage')}
            onPress={() => router.push('/labels')}
          >
            <Ionicons name="pricetags-outline" size={26} color={colors.primary} />
          </Pressable>
        </>
      )}
    </View>
  );
}

function Search({
  text,
  onChange,
  newName,
  onCreate,
}: {
  text: string;
  onChange: (text: string) => void;
  /** Offered for creating, if there is no such item yet. */
  newName?: string;
  onCreate: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.search}>
      <Input
        value={text}
        onChangeText={onChange}
        placeholder={t('items.searchOrCreate')}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {newName !== undefined && (
        <Pressable style={styles.create} accessibilityRole="button" onPress={onCreate}>
          <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
          <Text style={styles.createText}>{t('items.create', { name: newName })}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** What can be done with the selected items, and the sheets for it. */
function ArticleSelection({
  householdId,
  selection,
  chosen,
}: {
  householdId: string;
  selection: Selection;
  chosen: WithId<Ingredient>[];
}) {
  const { t } = useI18n();
  const actions = useArticleActions(householdId);
  const [sheet, setSheet] = useState<'edit' | 'merge' | null>(null);
  return (
    <>
      {selection.active && (
        <SelectionActions
          actions={[
            { title: t('common.edit'), icon: 'pricetags-outline', disabled: chosen.length === 0, onPress: () => setSheet('edit') },
            {
              title: t('common.merge'),
              icon: 'git-merge-outline',
              disabled: chosen.length < 2 || !actions.ready,
              onPress: () => setSheet('merge'),
            },
            {
              title: t('common.delete'),
              icon: 'trash-outline',
              danger: true,
              disabled: chosen.length === 0 || !actions.ready,
              onPress: () => actions.remove(chosen, selection.stop),
            },
          ]}
        />
      )}
      {sheet === 'edit' && (
        <BulkEditSheet
          householdId={householdId}
          ingredients={chosen}
          onClose={() => setSheet(null)}
          onApplied={() => {
            setSheet(null);
            selection.stop();
          }}
        />
      )}
      {sheet === 'merge' && (
        <KeepSheet
          title={t('common.keepTitle')}
          hint={t('items.keepHint')}
          options={chosen}
          onChoose={(kept) => {
            setSheet(null);
            afterClosing(() => actions.merge(kept, chosen.filter((i) => i.id !== kept.id), selection.stop));
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}

const FilterBar = memo(function FilterBar({
  labels,
  unlabeledCount,
  selected,
  onSelect,
}: {
  labels: WithId<Label>[];
  unlabeledCount: number;
  selected: Filter;
  onSelect: (filter: Filter) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.filterBar}
      contentContainerStyle={styles.filterBarContent}
      keyboardShouldPersistTaps="handled"
    >
      <Chip label={t('list.all')} selected={selected.type === 'all'} onPress={() => onSelect(ALL)} />
      {unlabeledCount > 0 && (
        <Chip
          label={t('items.unlabeledCount', { count: unlabeledCount })}
          selected={selected.type === 'unlabeled'}
          onPress={() => onSelect({ type: 'unlabeled' })}
        />
      )}
      {labels.map((label) => (
        <Chip
          key={label.id}
          label={label.name}
          selected={selected.type === 'label' && selected.labelId === label.id}
          onPress={() => onSelect({ type: 'label', labelId: label.id })}
        />
      ))}
    </ScrollView>
  );
});

/** Memoized so that the chips and the input do not have to wait for the list. */
const ArticleList = memo(function ArticleList({
  articles,
  emptyText,
  selected,
  onPress,
  onLongPress,
}: {
  articles: Article[];
  emptyText: string;
  /** `null` while nothing is being selected. */
  selected: readonly string[] | null;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <FlatList
      data={articles}
      extraData={selected}
      // Half the default: all rendered rows change when a selection starts. Still five screens in each direction.
      windowSize={11}
      keyExtractor={(article) => article.ingredient.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListEmptyComponent={<Text style={styles.empty}>{emptyText}</Text>}
      renderItem={({ item }) => (
        <ArticleRow
          id={item.ingredient.id}
          name={item.ingredient.name}
          labels={labelText(t, item)}
          pantryStaple={item.ingredient.pantryStaple}
          selected={selected?.includes(item.ingredient.id)}
          onPress={onPress}
          onLongPress={onLongPress}
        />
      )}
    />
  );
});

/** Memoized with plain values: only rows that show something new render again. */
const ArticleRow = memo(function ArticleRow({
  id,
  name,
  labels,
  pantryStaple,
  selected,
  onPress,
  onLongPress,
}: {
  id: string;
  name: string;
  labels: string;
  pantryStaple: boolean;
  selected?: boolean;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Pressable
      style={styles.row}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      onPress={() => onPress(id)}
      onLongPress={() => onLongPress(id)}
    >
      {selected !== undefined && <SelectionMark selected={selected} />}
      <View style={styles.rowText}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.detail}>{labels}</Text>
      </View>
      {pantryStaple && <Text style={styles.detail}>{t('items.pantry')}</Text>}
    </Pressable>
  );
});

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.m,
  },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.s },
  title: { flex: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  search: { paddingHorizontal: spacing.l, paddingTop: spacing.l, gap: spacing.s },
  create: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.m,
  },
  createText: { flex: 1, fontSize: 17, color: colors.primary },
  // Do not shrink: otherwise a long list squeezes the chips.
  filterBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.m },
  filterBarContent: { paddingHorizontal: spacing.l, gap: spacing.s, alignItems: 'center' },
  sorting: { paddingHorizontal: spacing.l, paddingTop: spacing.m },
  list: { paddingHorizontal: spacing.l, paddingTop: spacing.m, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    padding: spacing.m,
  },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
}));
