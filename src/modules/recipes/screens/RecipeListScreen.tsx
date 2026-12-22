import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Image, Pressable, SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { compareText, useI18n } from '../../../i18n';
import { normalizeName } from '../../../lib/catalog';
import { formatNumber } from '../../../lib/units';
import { Button, Input } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { usePendingDrafts, useRecipes } from '../api';
import { formatDuration, parseDuration } from '../duration';
import { sourceHost } from '../importRecipe';
import { matchesSearch } from '../search';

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
  /** Selection for the shopping list; `null` means that no selection is active. */
  const [selection, setSelection] = useState<string[] | null>(null);
  const [search, setSearch] = useState('');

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

  const selecting = selection !== null;
  const press = useCallback(
    (id: string, draft: boolean) => {
      if (selecting) {
        setSelection((current) =>
          current?.includes(id) ? current.filter((other) => other !== id) : [...(current ?? []), id],
        );
      } else {
        router.push({ pathname: draft ? '/recipe-draft/[id]' : '/recipe/[id]', params: { id } });
      }
    },
    [selecting],
  );
  const longPress = useCallback(
    (id: string, draft: boolean) => {
      if (!draft && !selecting) setSelection([id]);
    },
    [selecting],
  );

  function shopSelection() {
    if (!selection || selection.length === 0) return;
    router.push({ pathname: '/recipe-shopping', params: { ids: selection.join(',') } });
    setSelection(null);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{selection ? t('recipes.choose') : t('module.recipes')}</Text>
        {!selection && (
          <View style={styles.actions}>
            {recipes.data.length > 0 && (
              <Pressable hitSlop={12} accessibilityLabel={t('recipes.shop')} onPress={() => setSelection([])}>
                <Ionicons name="cart-outline" size={26} color={colors.primary} />
              </Pressable>
            )}
            <Pressable hitSlop={12} accessibilityLabel={t('nav.newRecipe')} onPress={() => router.push('/recipe-new')}>
              <Ionicons name="add-circle-outline" size={28} color={colors.primary} />
            </Pressable>
          </View>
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
      {selection && <Text style={styles.hint}>{t('recipes.chooseHint')}</Text>}

      <SectionList
        sections={selection ? sections.filter((section) => !section.draft) : sections}
        keyExtractor={(row) => row.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          recipes.loaded && drafts.loaded ? (
            <Text style={styles.empty}>
              {hasAny && normalizeName(searchText)
                ? t('common.noMatches')
                : t('recipes.empty')}
            </Text>
          ) : undefined
        }
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        renderItem={({ item, section }) => (
          <RecipeRow
            id={item.id}
            name={item.name}
            image={item.image}
            detail={item.detail}
            draft={section.draft}
            selected={selection?.includes(item.id)}
            onPress={press}
            onLongPress={longPress}
          />
        )}
      />

      {selection && (
        <View style={styles.footer}>
          <Button
            title={t('common.cancel')}
            variant="secondary"
            style={styles.footerButton}
            onPress={() => setSelection(null)}
          />
          <Button
            title={selection.length > 0 ? t('recipe.shopCount', { count: selection.length }) : t('recipe.shop')}
            style={styles.footerButton}
            disabled={selection.length === 0}
            onPress={shopSelection}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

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
    <Pressable style={styles.row} onPress={() => onPress(id, draft)} onLongPress={() => onLongPress(id, draft)}>
      {selected !== undefined && (
        <Ionicons
          name={selected ? 'checkbox' : 'square-outline'}
          size={24}
          color={selected ? colors.primary : colors.muted}
        />
      )}
      {image ? (
        <Image source={{ uri: image }} style={styles.thumbnail} />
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
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingTop: spacing.m,
  },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.l },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    marginTop: spacing.m,
  },
  searchInput: { flex: 1 },
  hint: { color: colors.muted, paddingHorizontal: spacing.l, marginTop: spacing.s },
  footer: {
    flexDirection: 'row',
    gap: spacing.m,
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  footerButton: { flex: 1 },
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
