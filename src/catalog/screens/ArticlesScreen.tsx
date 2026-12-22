import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { labelsInDefaultOrder } from '../../lib/lists';
import { Button, Chip, Input } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { ArticleSheet, ArticleSortingRun } from '../ArticleSheet';
import { createIngredient, useIngredients, useLabels, useLists } from '../api';

type Filter = { type: 'all' } | { type: 'unlabeled' } | { type: 'label'; labelId: string };

interface Article {
  ingredient: WithId<Ingredient>;
  /** Nur Labels, die es noch gibt, in der Reihenfolge der Liste „Alle“. */
  labels: WithId<Label>[];
}

function labelText(article: Article): string {
  return article.labels.length > 0 ? article.labels.map((label) => label.name).join(' · ') : 'Ohne Label';
}

/** Treffer über Name und Aliase; `query` ist bereits normalisiert. */
function matchesQuery(ingredient: Ingredient, query: string): boolean {
  return [ingredient.nameNormalized, ...ingredient.aliases].some((name) => name.includes(query));
}

/** Der Katalog: alle Artikel des Haushalts, nach Labels gefiltert. Bearbeitet wird im Artikel-Blatt. */
export function ArticlesScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { household } = useReadySession();
  const hid = household.id;
  const ingredients = useIngredients(hid);
  const labels = useLabels(hid);
  const lists = useLists(hid);

  const [text, setText] = useState('');
  const [filter, setFilter] = useState<Filter>({ type: 'all' });
  // Von außen vorgewählter Filter (z. B. aus der Label-Verwaltung). `at` unterscheidet zwei Aufrufe mit demselben Label.
  const params = useLocalSearchParams<{ label?: string; at?: string }>();
  const request = params.label ? `${params.label}:${params.at ?? ''}` : null;
  const [applied, setApplied] = useState<string | null>(null);
  if (request && request !== applied) {
    setApplied(request);
    setFilter({ type: 'label', labelId: params.label as string });
  }
  const [openId, setOpenId] = useState<string | null>(null);
  /** Artikel des laufenden Durchlaufs „Einsortieren“; `null` heißt: kein Durchlauf. */
  const [sortingIds, setSortingIds] = useState<string[] | null>(null);

  // Ohne Labels und Listen sähe kurz alles nach „Ohne Label“ aus.
  const loaded = ingredients.loaded && labels.loaded && lists.loaded;

  // Labels in der Reihenfolge der Liste „Alle“.
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  const articles = useMemo(
    () =>
      [...ingredients.data]
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .map((ingredient): Article => ({
          ingredient,
          labels: orderedLabels.filter((label) => ingredient.labelIds.includes(label.id)),
        })),
    [ingredients.data, orderedLabels],
  );

  const unlabeledCount = articles.filter((article) => article.labels.length === 0).length;

  // Den gewählten Filter gibt es nicht mehr (Label gelöscht, alles einsortiert): zurück zu „Alle“.
  const filterGone =
    (filter.type === 'label' && !orderedLabels.some((label) => label.id === filter.labelId)) ||
    (filter.type === 'unlabeled' && unlabeledCount === 0);
  if (loaded && filterGone) setFilter({ type: 'all' });
  const active: Filter = filterGone ? { type: 'all' } : filter;

  const query = normalizeName(text);
  // Derselbe Abgleich wie beim Hinzufügen zur Einkaufsliste: Was er findet, wird nicht doppelt angelegt.
  const match = findIngredient(text, ingredients.data);
  const canCreate = ingredients.loaded && query !== '' && !match;

  const inFilter = (article: Article) =>
    active.type === 'all' ||
    (active.type === 'unlabeled'
      ? article.labels.length === 0
      : article.labels.some((label) => label.id === active.labelId));
  // Ein Treffer über Singular/Plural („Tomaten“ → „Tomate“) enthält die Eingabe nicht wörtlich, gehört aber dazu.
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
    if (articles.length === 0) return 'Noch keine Artikel. Tippe oben einen Namen ein, um den ersten anzulegen.';
    const filterName =
      active.type === 'label'
        ? orderedLabels.find((label) => label.id === active.labelId)?.name
        : active.type === 'unlabeled'
          ? 'Ohne Label'
          : undefined;
    if (!query) return `Noch kein Artikel trägt das Label „${filterName}“.`;
    if (filterName && found.length > 0) return `Keine Treffer unter „${filterName}“ – unter „Alle“ gibt es welche.`;
    return canCreate ? 'Keine Treffer. Du kannst den Artikel oben anlegen.' : 'Keine Treffer.';
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Artikel</Text>
        <Pressable hitSlop={12} accessibilityLabel="Labels verwalten" onPress={() => router.push('/labels')}>
          <Ionicons name="pricetags-outline" size={26} color={colors.primary} />
        </Pressable>
      </View>

      <View style={styles.search}>
        <Input
          value={text}
          onChangeText={setText}
          placeholder="Artikel suchen oder anlegen"
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
        {canCreate && (
          <Pressable style={styles.create} accessibilityRole="button" onPress={create}>
            <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
            <Text style={styles.createText}>„{text.trim()}“ anlegen</Text>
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
            <Chip label="Alle" selected={active.type === 'all'} onPress={() => setFilter({ type: 'all' })} />
            {unlabeledCount > 0 && (
              <Chip
                label={`Ohne Label (${unlabeledCount})`}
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
              <Button title="Einsortieren" onPress={() => setSortingIds(visible.map((article) => article.ingredient.id))} />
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
                  <Text style={styles.detail}>{labelText(item)}</Text>
                </View>
                {item.ingredient.pantryStaple && <Text style={styles.detail}>Vorrat</Text>}
              </Pressable>
            )}
          />
        </>
      )}

      {/* Erst öffnen, wenn der Artikel da ist: Ein eben angelegter kommt mit dem nächsten Snapshot. */}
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
  // Nicht schrumpfen lassen: Sonst drückt eine lange Liste die Chips zusammen.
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
