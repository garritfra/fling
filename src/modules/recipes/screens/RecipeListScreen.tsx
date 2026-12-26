import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Image, Pressable, SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIngredients } from '../../../catalog/api';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useReadySession } from '../../../core/session';
import { compareText, useI18n } from '../../../i18n';
import { normalizeName } from '../../../lib/catalog';
import { formatNumber } from '../../../lib/units';
import { offerUndo } from '../../../lib/undo';
import { Input } from '../../../ui/components';
import { confirm, nameList } from '../../../ui/confirm';
import {
  Inert,
  SelectButton,
  SelectionActions,
  SelectionHeader,
  SelectionMark,
  useHiddenTabBar,
  useSelection,
} from '../../../ui/selection';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { deleteRecipes, usePendingDrafts, useRecipes } from '../api';
import { formatDuration, parseDuration } from '../duration';
import { sourceHost } from '../importRecipe';
import { matchesSearch } from '../search';
import { ExportSheet } from './ExportSheet';

interface Row {
  id: string;
  name: string;
  image?: string;
  detail: string;
}

interface Section {
  title: string;
  draft: boolean;
  data: Row[];
}

function duration(totalTime: string | undefined): string | undefined {
  const minutes = parseDuration(totalTime);
  return minutes ? formatDuration(minutes) : undefined;
}

export function RecipeListScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { household } = useReadySession();
  const hid = household.id;
  const recipes = useRecipes(hid);
  const drafts = usePendingDrafts(hid);
  const ingredients = useIngredients(hid);
  const existing = useMemo(
    () => (recipes.loaded ? new Set(recipes.data.map((r) => r.id)) : undefined),
    [recipes.loaded, recipes.data],
  );
  const selection = useSelection(existing);
  useHiddenTabBar(selection.active);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  const hasAny = recipes.data.length > 0 || drafts.data.length > 0;

  // The input reacts first, the list below follows.
  const searchText = useDeferredValue(search);
  // The items only matter while searching. Otherwise, changing one does not affect the list.
  const searchedItems = normalizeName(searchText) ? ingredients.data : undefined;

  const sections = useMemo(() => {
    const result: Section[] = [];
    const catalog = searchedItems && new Map(searchedItems.map((i) => [i.id, i]));
    // Drafts: only name and lines. Recipes: also the names of their items.
    const foundDrafts = drafts.data.filter((d) => matchesSearch(d.recipe, searchText));
    const foundRecipes = recipes.data.filter((r) => matchesSearch(r, searchText, catalog));
    if (foundDrafts.length > 0) {
      result.push({
        title: t('draft.toReview'),
        draft: true,
        data: [...foundDrafts]
          .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis())
          .map((d) => ({
            id: d.id,
            name: d.recipe.name,
            image: d.recipe.image,
            detail: [t('draft.label'), sourceHost(d.recipe.isBasedOn)].filter(Boolean).join(' · '),
          })),
      });
    }
    if (foundRecipes.length > 0) {
      result.push({
        title: t('module.recipes'),
        draft: false,
        data: [...foundRecipes]
          .sort((a, b) => compareText(a.name, b.name, language))
          .map((r) => ({
            id: r.id,
            name: r.name,
            image: r.image,
            detail: [
              r.ext.servings === 1
                ? t('recipe.oneServing')
                : t('recipe.servingsCount', { amount: formatNumber(r.ext.servings, language) }),
              duration(r.totalTime),
              sourceHost(r.isBasedOn),
            ]
              .filter(Boolean)
              .join(' · '),
          })),
      });
    }
    return result;
  }, [recipes.data, drafts.data, searchedItems, searchText, t, language]);

  const { active: selecting, ids, start, toggle } = selection;
  const visibleIds = useMemo(() => sections.filter((s) => !s.draft).flatMap((s) => s.data.map((row) => row.id)), [sections]);
  const press = useCallback(
    (id: string, draft: boolean) => {
      if (selecting) toggle(id);
      else router.push({ pathname: draft ? '/recipe-draft/[id]' : '/recipe/[id]', params: { id } });
    },
    [selecting, toggle],
  );
  const longPress = useCallback(
    (id: string, draft: boolean) => {
      if (selecting) toggle(id);
      else if (!draft) start(id);
    },
    [selecting, start, toggle],
  );

  const searching = hasAny && normalizeName(searchText) !== '';
  const emptyText = recipes.loaded && drafts.loaded ? t(searching ? 'common.noMatches' : 'recipes.empty') : undefined;

  function shopSelection() {
    if (!ids?.length) return;
    router.push({ pathname: '/recipe-shopping', params: { ids: ids.join(',') } });
    selection.stop();
  }

  function deleteSelection() {
    const chosen = recipes.data.filter((recipe) => ids?.includes(recipe.id));
    const single = chosen.length === 1;
    const name = chosen[0]?.name ?? '';
    confirm({
      title: single ? t('common.deleteTitle', { name }) : t('recipes.deleteTitle', { count: chosen.length }),
      text: single ? undefined : nameList(chosen.map((recipe) => recipe.name)),
      action: t('common.delete'),
      onConfirm: () => {
        const undo = deleteRecipes(hid, chosen);
        selection.stop();
        offerUndo(single ? t('undo.deleted', { name }) : t('recipes.deleted', { count: chosen.length }), undo);
      },
    });
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        {selecting ? (
          <SelectionHeader selection={selection} visible={visibleIds} />
        ) : (
          <>
            <Text style={styles.title}>{t('module.recipes')}</Text>
            {recipes.data.length > 0 && <SelectButton onPress={() => start()} />}
            <Pressable
              style={styles.icon}
              accessibilityRole="button"
              accessibilityLabel={t('nav.newRecipe')}
              onPress={() => router.push('/recipe-new')}
            >
              <Ionicons name="add-circle-outline" size={28} color={colors.primary} />
            </Pressable>
          </>
        )}
      </View>
      {hasAny && (
        <View style={styles.search}>
          <Input
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={t('recipes.search')}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {search !== '' && (
            <Pressable hitSlop={12} accessibilityLabel={t('common.clearSearch')} onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={22} color={colors.muted} />
            </Pressable>
          )}
        </View>
      )}
      {ids?.length === 0 && <Text style={styles.hint}>{t('recipes.chooseHint')}</Text>}

      <RecipeList
        sections={sections}
        emptyText={emptyText}
        selected={ids}
        onPress={press}
        onLongPress={longPress}
      />

      {selecting && (
        <SelectionActions
          actions={[
            { title: t('recipes.toList'), icon: 'cart-outline', disabled: !ids?.length, onPress: shopSelection },
            { title: t('export.action'), icon: 'share-social-outline', disabled: !ids?.length, onPress: () => setExporting(true) },
            { title: t('common.delete'), icon: 'trash-outline', danger: true, disabled: !ids?.length, onPress: deleteSelection },
          ]}
        />
      )}
      {exporting && ids && ids.length > 0 && (
        <ExportSheet
          recipes={recipes.data.filter((recipe) => ids.includes(recipe.id))}
          onClose={() => setExporting(false)}
          onDone={() => {
            setExporting(false);
            selection.stop();
          }}
        />
      )}
    </SafeAreaView>
  );
}

/** Memoized so that the input does not have to wait for the list. */
const RecipeList = memo(function RecipeList({
  sections,
  emptyText,
  selected,
  onPress,
  onLongPress,
}: {
  sections: Section[];
  /** `undefined` while loading. */
  emptyText: string | undefined;
  /** `null` while nothing is being selected. */
  selected: readonly string[] | null;
  onPress: (id: string, draft: boolean) => void;
  onLongPress: (id: string, draft: boolean) => void;
}) {
  const styles = useStyles();
  return (
    <SectionList
      sections={sections}
      extraData={selected}
      keyExtractor={(row) => row.id}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={emptyText !== undefined ? <Text style={styles.empty}>{emptyText}</Text> : undefined}
      ListFooterComponent={emptyText !== undefined && !selected ? <FeedbackLink /> : undefined}
      renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
      renderItem={({ item, section }) => (
        <Inert when={selected !== null && section.draft}>
          <RecipeRow
            id={item.id}
            name={item.name}
            image={item.image}
            detail={item.detail}
            draft={section.draft}
            selected={section.draft ? undefined : selected?.includes(item.id)}
            onPress={onPress}
            onLongPress={onLongPress}
          />
        </Inert>
      )}
    />
  );
});

/** Memoized with plain values: only rows that show something new render again. */
const RecipeRow = memo(function RecipeRow({
  id,
  name,
  image,
  detail,
  draft,
  selected,
  onPress,
  onLongPress,
}: Row & {
  draft: boolean;
  /** `undefined` while no selection is active. */
  selected?: boolean;
  onPress: (id: string, draft: boolean) => void;
  onLongPress: (id: string, draft: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      style={styles.row}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      onPress={() => onPress(id, draft)}
      onLongPress={() => onLongPress(id, draft)}
    >
      {selected !== undefined && <SelectionMark selected={selected} />}
      {image ? (
        // Android would otherwise keep the full image of the recipe page in memory for every row.
        <Image source={{ uri: image }} resizeMethod="resize" style={styles.thumbnail} />
      ) : (
        <View style={[styles.thumbnail, styles.placeholder]}>
          <Ionicons name="restaurant-outline" size={22} color={colors.muted} />
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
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
  title: { flex: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.s },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    marginTop: spacing.m,
  },
  searchInput: { flex: 1 },
  hint: { color: colors.muted, paddingHorizontal: spacing.l, marginTop: spacing.s },
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
    textTransform: 'uppercase',
    marginTop: spacing.l,
    marginBottom: spacing.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    padding: spacing.s,
  },
  thumbnail: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.border },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
}));
