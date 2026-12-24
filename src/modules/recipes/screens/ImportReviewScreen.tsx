import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { compareText, useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Centered, Row, Section } from '../../../ui/components';
import { SelectionMark } from '../../../ui/selection';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { importRecipes, useRecipes } from '../api';
import { formatDuration, parseDuration } from '../duration';
import { sourceHost } from '../importRecipe';
import { pendingImport } from '../pendingImport';
import { isKnown, planImport, type ImportResult } from '../recipeFiles';

/** Several recipes from one file: one review for all of them instead of a draft for each. */
export function ImportReviewScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { household } = useReadySession();
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const [result] = useState(pendingImport);

  if (!result) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('importReview.gone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  if (!recipes.loaded || !ingredients.loaded) return null;
  return <Review result={result} />;
}

function Review({ result }: { result: ImportResult }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { household } = useReadySession();
  const existing = useRecipes(household.id).data;
  const catalog = useIngredients(household.id).data;
  const [showingItems, setShowingItems] = useState(false);

  // Decided once: importing itself would otherwise turn everything into duplicates.
  const [entries] = useState(() =>
    result.recipes
      .map(({ recipe, leftOut }, id) => ({ id, recipe, leftOut, known: isKnown(recipe, existing) }))
      .sort((a, b) => compareText(a.recipe.name, b.recipe.name, language)),
  );
  const [chosen, setChosen] = useState(() => new Set(entries.filter((e) => !e.known).map((e) => e.id)));
  const selected = useMemo(() => entries.filter((e) => chosen.has(e.id)), [entries, chosen]);
  const plan = useMemo(() => {
    let next = 0;
    return planImport(selected.map((e) => e.recipe), catalog, () => `new${next++}`);
  }, [selected, catalog]);

  const fresh = entries.filter((e) => !e.known);
  const known = entries.filter((e) => e.known);
  const tags = selected.some((e) => e.leftOut.tags.length > 0);
  const headings = selected.some((e) => e.leftOut.headings.length > 0);
  const allFresh = fresh.every((e) => chosen.has(e.id));

  function toggle(id: number) {
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function save() {
    const undo = importRecipes(household.id, selected.map((e) => e.recipe), catalog);
    router.dismissAll();
    offerUndo(t('importReview.done', { count: selected.length }), undo);
  }

  const row = ({ id, recipe }: (typeof entries)[number]) => {
    const minutes = parseDuration(recipe.totalTime);
    const detail = [
      t('importReview.ingredients', { count: recipe.recipeIngredient.length }),
      minutes ? formatDuration(minutes) : undefined,
      sourceHost(recipe.isBasedOn),
    ];
    return (
      <Pressable
        key={id}
        style={styles.row}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: chosen.has(id) }}
        onPress={() => toggle(id)}
      >
        <SelectionMark selected={chosen.has(id)} />
        <View style={styles.rowText}>
          <Text style={styles.name}>{recipe.name}</Text>
          <Text style={styles.detail}>{detail.filter(Boolean).join(' · ')}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Section title={result.fileName ?? t('importReview.pasted')}>
          <Card>
            <Row
              title={t('importReview.newItems', { count: plan.items.length })}
              detail={t(plan.items.length > 0 ? 'importReview.newItemsDetail' : 'importReview.noNewItems')}
              icon="pricetags-outline"
              chevron={plan.items.length > 0}
              onPress={plan.items.length > 0 ? () => setShowingItems(true) : undefined}
            />
            {(tags || headings) && (
              <Row
                title={t('leftOut.title')}
                detail={t(tags && headings ? 'leftOut.both' : tags ? 'leftOut.tagsOnly' : 'leftOut.headingsOnly')}
                icon="information-circle-outline"
              />
            )}
          </Card>
        </Section>

        {fresh.length > 0 && (
          <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Text style={styles.groupTitle}>{t('importReview.new', { count: fresh.length })}</Text>
              <Pressable
                style={styles.all}
                accessibilityRole="button"
                onPress={() =>
                  setChosen((current) => {
                    const others = [...current].filter((id) => !fresh.some((e) => e.id === id));
                    return new Set(allFresh ? others : [...others, ...fresh.map((e) => e.id)]);
                  })
                }
              >
                <Text style={styles.allText}>{t(allFresh ? 'select.none' : 'select.all')}</Text>
              </Pressable>
            </View>
            {fresh.map(row)}
          </View>
        )}
        {known.length > 0 && (
          <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Text style={styles.groupTitle}>{t('importReview.known', { count: known.length })}</Text>
            </View>
            {known.map(row)}
          </View>
        )}
        {result.unreadable.length > 0 && (
          <Section title={t('importReview.unreadable', { count: result.unreadable.length })}>
            <Card>
              {result.unreadable.map((path) => (
                <Row key={path} title={path} leading={<Ionicons name="alert-circle-outline" size={22} color={colors.danger} />} />
              ))}
            </Card>
          </Section>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          title={selected.length > 0 ? t('importReview.import', { count: selected.length }) : t('recipes.noneSelected')}
          disabled={selected.length === 0}
          onPress={save}
        />
      </View>

      {showingItems && (
        <Sheet
          title={t('importReview.newItems', { count: plan.items.length })}
          subtitle={t('importReview.newItemsHint')}
          onClose={() => setShowingItems(false)}
        >
          <Text style={styles.items}>
            {plan.items
              .map((item) => item.name)
              .sort((a, b) => compareText(a, b, language))
              .join('\n')}
          </Text>
        </Sheet>
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  muted: { color: colors.muted },
  content: { padding: spacing.l },
  group: { marginBottom: spacing.xl },
  groupHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  groupTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  all: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.s },
  allText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: 56,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  items: { fontSize: 16, lineHeight: 28, color: colors.text },
  footer: { padding: spacing.l, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
}));
