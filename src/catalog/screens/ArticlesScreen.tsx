import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useI18n, type Translate } from '../../i18n';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { labelsInDefaultOrder } from '../../lib/lists';
import { Button, Chip, Input } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { ArticleSheet, ArticleSortingRun } from '../ArticleSheet';
import { createIngredient, useIngredients, useLabels, useLists } from '../api';

type Filter = { type: 'all' } | { type: 'unlabeled' } | { type: 'label'; labelId: string };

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

/** The catalog: all items of the household, filtered by label. Editing happens in the item sheet. */
export function ArticlesScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { household } = useReadySession();
  const hid = household.id;
  const ingredients = useIngredients(hid);
  const labels = useLabels(hid);
  const lists = useLists(hid);

  const [text, setText] = useState('');
  const [filter, setFilter] = useState<Filter>({ type: 'all' });
  // Filter preselected from elsewhere (e.g. label management). `at` tells apart two visits with the same label.
  const params = useLocalSearchParams<{ label?: string; at?: string }>();
  const request = params.label ? `${params.label}:${params.at ?? ''}` : null;
  const [applied, setApplied] = useState<string | null>(null);
  if (request && request !== applied) {
    setApplied(request);
    setFilter({ type: 'label', labelId: params.label as string });
  }
  const [openId, setOpenId] = useState<string | null>(null);
  /** Items of the current sorting run; `null` means no run. */
  const [sortingIds, setSortingIds] = useState<string[] | null>(null);

  // Without labels and lists, everything would briefly look unlabeled.
  const loaded = ingredients.loaded && labels.loaded && lists.loaded;

  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  const articles = useMemo(
    () =>
      [...ingredients.data]
        .sort((a, b) => a.name.localeCompare(b.name, language))
        .map((ingredient): Article => ({
          ingredient,
          labels: orderedLabels.filter((label) => ingredient.labelIds.includes(label.id)),
        })),
    [ingredients.data, orderedLabels, language],
  );

  const unlabeledCount = articles.filter((article) => article.labels.length === 0).length;

  // The selected filter is gone (label deleted, everything sorted): back to "All".
  const filterGone =
    (filter.type === 'label' && !orderedLabels.some((label) => label.id === filter.labelId)) ||
    (filter.type === 'unlabeled' && unlabeledCount === 0);
  if (loaded && filterGone) setFilter({ type: 'all' });
  const active: Filter = filterGone ? { type: 'all' } : filter;

  const query = normalizeName(text);
  // The same matching as when adding to the shopping list: whatever it finds is not created twice.
  const match = findIngredient(text, ingredients.data);
  const canCreate = ingredients.loaded && query !== '' && !match;

  const inFilter = (article: Article) =>
    active.type === 'all' ||
    (active.type === 'unlabeled'
      ? article.labels.length === 0
      : article.labels.some((label) => label.id === active.labelId));
  // A singular/plural match ("onions" → "onion") does not contain the input literally but belongs here.
  const inSearch = (article: Article) =>
    !query || article.ingredient.id === match?.id || matchesQuery(article.ingredient, query);

  const found = articles.filter(inSearch);
  const visible = found.filter(inFilter);
  const open = articles.find((article) => article.ingredient.id === openId);

  function openArticle(id: string) {
    Keyboard.dismiss();
    setOpenId(id);
  }

  function create() {
    const id = createIngredient(hid, text);
    setText('');
    openArticle(id);
  }

  function emptyText(): string {
    if (articles.length === 0) return t('items.empty');
    const filterName =
      active.type === 'label'
        ? orderedLabels.find((label) => label.id === active.labelId)?.name
        : active.type === 'unlabeled'
          ? t('labels.none')
          : undefined;
    if (!query) return t('items.emptyLabel', { name: filterName ?? '' });
    if (filterName && found.length > 0) return t('items.matchesInAll', { name: filterName });
    return canCreate ? t('items.canCreate') : t('common.noMatches');
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('nav.articles')}</Text>
        <Pressable hitSlop={12} accessibilityLabel={t('labels.manage')} onPress={() => router.push('/labels')}>
          <Ionicons name="pricetags-outline" size={26} color={colors.primary} />
        </Pressable>
      </View>

      <View style={styles.search}>
        <Input
          value={text}
          onChangeText={setText}
          placeholder={t('items.searchOrCreate')}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
        {canCreate && (
          <Pressable style={styles.create} accessibilityRole="button" onPress={create}>
            <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
            <Text style={styles.createText}>{t('items.create', { name: text.trim() })}</Text>
          </Pressable>
        )}
      </View>

      {loaded && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterBar}
            contentContainerStyle={styles.filterBarContent}
            keyboardShouldPersistTaps="handled"
          >
            <Chip label={t('list.all')} selected={active.type === 'all'} onPress={() => setFilter({ type: 'all' })} />
            {unlabeledCount > 0 && (
              <Chip
                label={t('items.unlabeledCount', { count: unlabeledCount })}
                selected={active.type === 'unlabeled'}
                onPress={() => setFilter({ type: 'unlabeled' })}
              />
            )}
            {orderedLabels.map((label) => (
              <Chip
                key={label.id}
                label={label.name}
                selected={active.type === 'label' && active.labelId === label.id}
                onPress={() => setFilter({ type: 'label', labelId: label.id })}
              />
            ))}
          </ScrollView>

          {active.type === 'unlabeled' && visible.length > 0 && (
            <View style={styles.sorting}>
              <Button title={t('items.sort')} onPress={() => setSortingIds(visible.map((article) => article.ingredient.id))} />
            </View>
          )}

          <FlatList
            data={visible}
            keyExtractor={(article) => article.ingredient.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<Text style={styles.empty}>{emptyText()}</Text>}
            renderItem={({ item }) => (
              <Pressable style={styles.row} onPress={() => openArticle(item.ingredient.id)}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{item.ingredient.name}</Text>
                  <Text style={styles.detail}>{labelText(t, item)}</Text>
                </View>
                {item.ingredient.pantryStaple && <Text style={styles.detail}>{t('items.pantry')}</Text>}
              </Pressable>
            )}
          />
        </>
      )}

      {/* Only open once the item is there: one that was just created arrives with the next snapshot. */}
      {open && <ArticleSheet householdId={hid} ingredientId={open.ingredient.id} onClose={() => setOpenId(null)} />}

      {sortingIds && <ArticleSortingRun householdId={hid} ingredientIds={sortingIds} onClose={() => setSortingIds(null)} />}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingTop: spacing.m,
  },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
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
