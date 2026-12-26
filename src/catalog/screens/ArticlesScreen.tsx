import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Label, WithId } from '../../../schema';
import { FeedbackLink } from '../../core/screens/FeedbackLink';
import { useReadySession } from '../../core/session';
import { useHandler } from '../../core/useHandler';
import { compareText, useI18n, type Translate } from '../../i18n';
import { matchedAlias, normalizeName } from '../../lib/catalog';
import { ALL_LIST_ID, labelsInDefaultOrder } from '../../lib/lists';
import { useShoppingItems } from '../../modules/shopping/api';
import { formatTotals, groupByIngredient } from '../../modules/shopping/grouping';
import { Card, Input, Row } from '../../ui/components';
import { useLayout } from '../../ui/layout';
import { afterClosing } from '../../ui/sheets';
import {
  Inert,
  SelectButton,
  SelectionActions,
  SelectionHeader,
  useHiddenTabBar,
  useSelection,
  type Selection,
} from '../../ui/selection';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { useAddToList, useArticleActions } from '../actions';
import { ArticleSheet } from '../ArticleSheet';
import { ArticleSortingRun } from '../ArticleSortingRun';
import { BulkEditSheet, KeepSheet } from '../CatalogSheets';
import { createIngredient, useIngredients, useLabels, useLists } from '../api';
import { searchItems } from '../search';
import { FilterBar } from './ArticleFilter';
import { ArticleList, isUnsorted, sectionsByLabel, type Article, type ArticleSection } from './ArticleList';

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

/** The selected label, or `ALL_LIST_ID`. Falls back to that once the label is gone. */
function useFilter(labels: WithId<Label>[], loaded: boolean): [string, (labelId: string) => void] {
  const [filter, setFilter] = useState(ALL_LIST_ID);
  // Filter preselected from elsewhere (e.g. label management). `at` tells apart two visits with the same label.
  const params = useLocalSearchParams<{ label?: string; at?: string }>();
  const request = params.label ? `${params.label}:${params.at ?? ''}` : null;
  const [applied, setApplied] = useState<string | null>(null);
  if (request && request !== applied) {
    setApplied(request);
    setFilter(params.label as string);
  }

  const gone = filter !== ALL_LIST_ID && !labels.some((label) => label.id === filter);
  if (loaded && gone) setFilter(ALL_LIST_ID);
  return [gone ? ALL_LIST_ID : filter, setFilter];
}

/** What is open on the shopping list: the amounts by item. `undefined` while loading. */
function useOnList(householdId: string): ReadonlyMap<string, string> | undefined {
  const { language } = useI18n();
  const { data, loaded } = useShoppingItems(householdId);
  return useMemo(() => {
    if (!loaded) return undefined;
    const groups = groupByIngredient(data.filter((item) => !item.checkedAt), new Map());
    return new Map(groups.map((group) => [group.ingredientId, formatTotals(group.totals, language)]));
  }, [data, loaded, language]);
}

/** The items to show, for the search or else the filter, and what to say about each. */
function useSections(ingredients: WithId<Ingredient>[], articles: Article[], labels: WithId<Label>[], text: string, filter: string) {
  const { t } = useI18n();
  const searching = normalizeName(text) !== '';
  const search = useMemo(() => searchItems(text, ingredients), [text, ingredients]);

  // A search covers all items: whoever looks for something should not have to know its label.
  const sections = useMemo((): ArticleSection[] => {
    if (searching) {
      const byId = new Map(articles.map((article) => [article.ingredient.id, article]));
      const toArticles = (found: WithId<Ingredient>[]) => found.flatMap((ingredient) => byId.get(ingredient.id) ?? []);
      if (search.found.length > 0) return [{ key: 'found', data: toArticles(search.found) }];
      if (search.resembling.length > 0) return [{ key: 'resembling', title: t('items.didYouMean'), data: toArticles(search.resembling) }];
      return [];
    }
    if (filter === ALL_LIST_ID) return sectionsByLabel(articles, labels, { other: t('labels.other'), unlabeled: t('labels.none') });
    const data = articles.filter((article) => article.labels.some((label) => label.id === filter));
    return data.length > 0 ? [{ key: filter, data }] : [];
  }, [searching, search, articles, filter, labels, t]);

  /** Why an item was found. If the name says it, the labels are more useful. */
  const detailOf = useMemo(() => {
    if (!searching) return undefined;
    return ({ ingredient, labels: own }: Article) => {
      const alias = matchedAlias(ingredient, text);
      if (alias) return t('items.alsoKnownAs', { name: alias });
      return own.map((label) => label.name).join(' · ') || (ingredient.fitsNoLabel ? t('labels.other') : '');
    };
  }, [searching, text, t]);

  return { searching, search, sections, detailOf };
}

/** Why no item is visible. `newName` is offered for creating, which says enough. */
function emptyText(t: Translate, searching: boolean, newName: string | undefined, articles: Article[], label?: Label): string {
  if (searching) return newName ? '' : t('common.noMatches');
  return articles.length === 0 ? t('items.empty') : t('items.emptyLabel', { name: label?.name ?? '' });
}

/** The catalog: all items of the household by label. Tapping one opens the item sheet, "+" puts it on the shopping list. */
export function ArticlesScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { split } = useLayout();
  const { household } = useReadySession();
  const hid = household.id;
  const { ingredients, orderedLabels, articles, loaded } = useArticles(hid);
  const onList = useOnList(hid);
  const addToList = useAddToList(hid);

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

  const [selectedFilter, setFilter] = useFilter(orderedLabels, loaded);

  // The input and the chips react first, the list below follows.
  const searchText = useDeferredValue(text);
  const filter = useDeferredValue(selectedFilter);

  const unlabeled = useMemo(() => articles.filter(isUnsorted), [articles]);
  const { searching, search, sections, detailOf } = useSections(ingredients.data, articles, orderedLabels, searchText, filter);
  const newName = ingredients.loaded && searching && !search.match && !selection.active ? searchText.trim() : undefined;

  const visibleIds = useMemo(() => sections.flatMap((section) => section.data.map((article) => article.ingredient.id)), [sections]);
  const chosen = useMemo(() => {
    const ids = new Set(selection.ids);
    return articles.map((article) => article.ingredient).filter((i) => ids.has(i.id));
  }, [articles, selection.ids]);
  const open = articles.find((article) => article.ingredient.id === openId);

  const openArticle = useCallback((id: string) => {
    Keyboard.dismiss();
    setOpenId(id);
  }, []);
  const close = useCallback(() => setOpenId(null), []);
  const add = useHandler((id: string) => {
    const ingredient = ingredients.data.find((i) => i.id === id);
    if (ingredient) addToList(ingredient);
  });

  const create = useHandler(() => {
    const id = createIngredient(hid, text);
    setText('');
    openArticle(id);
  });

  /** Enter: opens the item that is clearly meant, creates one if there is nothing like it. */
  function submit() {
    if (!ingredients.loaded || selection.active || !normalizeName(text)) return;
    const { match, found, resembling } = searchItems(text, ingredients.data);
    const target = match ?? (found.length === 1 ? found[0] : undefined);
    if (target) openArticle(target.id);
    else if (found.length === 0 && resembling.length === 0) create();
  }

  const showSorting = !searching && filter === ALL_LIST_ID && unlabeled.length > 0;
  // Kept while they are the same, otherwise the whole list would render again.
  const header = useMemo(
    () =>
      showSorting ? (
        <UnlabeledRow
          count={unlabeled.length}
          inert={selection.active}
          onSort={() => setSortingIds(unlabeled.map((article) => article.ingredient.id))}
        />
      ) : undefined,
    [showSorting, selection.active, unlabeled],
  );
  const footer = useMemo(() => {
    if (newName) return <CreateRow name={newName} onCreate={create} />;
    return selection.active ? undefined : <FeedbackLink />;
  }, [newName, create, selection.active]);

  // Only open once the item is there: one that was just created arrives with the next snapshot.
  const sheet = open && (
    <ArticleSheet
      // Starts over with every item, also next to the list, where it stays open.
      key={open.ingredient.id}
      householdId={hid}
      ingredientId={open.ingredient.id}
      docked={split}
      onClose={close}
    />
  );

  return (
    <SafeAreaView style={[styles.screen, split && styles.split]} edges={['top']}>
      <View style={styles.main}>
        <Header selection={selection} visible={visibleIds} canSelect={articles.length > 0} />
        <Search text={text} onChange={setText} onSubmit={submit} />

        {loaded && (
          <>
            {!searching && <FilterBar labels={orderedLabels} selected={selectedFilter} onSelect={setFilter} />}
            <ArticleList
              sections={sections}
              emptyText={emptyText(t, searching, newName, articles, orderedLabels.find((label) => label.id === filter))}
              header={header}
              footer={footer}
              detailOf={detailOf}
              onList={onList}
              openId={split ? open?.ingredient.id : undefined}
              selected={selection.ids}
              onPress={selection.active ? selection.toggle : openArticle}
              onLongPress={selection.active ? selection.toggle : selection.start}
              onAdd={add}
            />
          </>
        )}

        <ArticleSelection householdId={hid} selection={selection} chosen={chosen} />
      </View>

      {split ? <SidePanel hint={t('items.openHint')}>{sheet}</SidePanel> : sheet}

      {sortingIds && <ArticleSortingRun householdId={hid} ingredientIds={sortingIds} onClose={() => setSortingIds(null)} />}
    </SafeAreaView>
  );
}

/** How many items still have to be sorted, and the way to change that. */
function UnlabeledRow({ count, inert, onSort }: { count: number; inert: boolean; onSort: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Inert when={inert}>
      <Card>
        <Row
          title={t('items.unlabeledCount', { count })}
          icon="pricetag-outline"
          trailing={<Text style={styles.sort}>{t('items.sortShort')}</Text>}
          onPress={onSort}
        />
      </Card>
    </Inert>
  );
}

function CreateRow({ name, onCreate }: { name: string; onCreate: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <View style={styles.create}>
      <Card>
        <Row title={t('items.create', { name })} icon="add" tone="accent" onPress={onCreate} />
      </Card>
    </View>
  );
}

/** Large windows show the item next to the list. */
function SidePanel({ hint, children }: { hint: string; children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.panel}>{children || <Text style={styles.panelHint}>{hint}</Text>}</View>;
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
            <Ionicons name="options-outline" size={26} color={colors.primary} />
          </Pressable>
        </>
      )}
    </View>
  );
}

function Search({ text, onChange, onSubmit }: { text: string; onChange: (text: string) => void; onSubmit: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.search}>
      <Input
        style={styles.searchInput}
        value={text}
        onChangeText={onChange}
        placeholder={t('items.searchOrCreate')}
        accessibilityLabel={t('items.searchOrCreate')}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
      />
      <Ionicons style={styles.searchIcon} name="search" size={20} color={colors.muted} />
      {text !== '' && (
        <Pressable
          style={styles.clear}
          accessibilityRole="button"
          accessibilityLabel={t('common.clearSearch')}
          onPress={() => onChange('')}
        >
          <Ionicons name="close" size={20} color={colors.muted} />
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
  // Wider rows are hard to read.
  split: { flexDirection: 'row', width: '100%', maxWidth: 1140, marginHorizontal: 'auto' },
  main: { flex: 1 },
  panel: { width: 420, borderLeftWidth: 1, borderLeftColor: colors.border, backgroundColor: colors.background },
  panelHint: { margin: 'auto', color: colors.muted },
  search: { justifyContent: 'center', marginHorizontal: spacing.l, marginTop: spacing.s },
  searchInput: { paddingHorizontal: 40 },
  searchIcon: { position: 'absolute', left: spacing.m, pointerEvents: 'none' },
  clear: { position: 'absolute', right: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  sort: { fontSize: 16, fontWeight: '600', color: colors.primary },
  create: { marginTop: spacing.l },
}));
