import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { compareText, useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Centered, Row, Section } from '../../../ui/components';
import { SelectionMark } from '../../../ui/selection';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { importRecipes, planRecipes, useRecipes } from '../api';
import { formatDuration, parseDuration } from '../duration';
import { sourceHost } from '../importRecipe';
import { pendingImport } from '../pendingImport';
import { isKnown, planFor, type ImportResult } from '../recipeFiles';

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

interface Entry {
  /** Position in the plan. */
  index: number;
  name: string;
  detail: string;
  known: boolean;
}

function Review({ result }: { result: ImportResult }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { household } = useReadySession();
  const existing = useRecipes(household.id).data;
  const catalog = useIngredients(household.id).data;
  const [showingItems, setShowingItems] = useState(false);

  // Both decided once: importing itself would otherwise turn everything into duplicates.
  const [fullPlan] = useState(() => planRecipes(household.id, result.recipes.map((r) => r.recipe), catalog));
  const [entries] = useState(() =>
    result.recipes
      .map(({ recipe }, index): Entry => {
        const minutes = parseDuration(recipe.totalTime);
        const detail = [
          t('importReview.ingredients', { count: recipe.recipeIngredient.length }),
          minutes ? formatDuration(minutes) : undefined,
          sourceHost(recipe.isBasedOn),
        ];
        return { index, name: recipe.name, detail: detail.filter(Boolean).join(' · '), known: isKnown(recipe, existing) };
      })
      .sort((a, b) => compareText(a.name, b.name, language)),
  );
  const fresh = entries.filter((e) => !e.known);
  const known = entries.filter((e) => e.known);

  const [chosen, setChosen] = useState(() => new Set(fresh.map((e) => e.index)));
  const plan = useMemo(() => planFor(fullPlan, (index) => chosen.has(index)), [fullPlan, chosen]);
  const leftOut = result.recipes.filter((_, index) => chosen.has(index)).map((r) => r.leftOut);
  const tags = leftOut.some((l) => l.tags.length > 0);
  const headings = leftOut.some((l) => l.headings.length > 0);
  const allFresh = fresh.every((e) => chosen.has(e.index));

  const toggle = useCallback((index: number) => {
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }, []);

  function toggleFresh() {
    setChosen((current) => {
      const next = new Set(current);
      for (const { index } of fresh) {
        if (allFresh) next.delete(index);
        else next.add(index);
      }
      return next;
    });
  }

  function save() {
    const { undo } = importRecipes(household.id, plan);
    router.dismissAll();
    offerUndo(t('importReview.done', { count: plan.recipes.length }), undo);
  }

  const sections = [
    { key: 'new', title: t('importReview.new', { count: fresh.length }), data: fresh },
    { key: 'known', title: t('importReview.known', { count: known.length }), data: known },
  ].filter((section) => section.data.length > 0);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <SectionList
        sections={sections}
        extraData={chosen}
        keyExtractor={(entry) => String(entry.index)}
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <Section title={result.fileName ?? t(result.fromFile ? 'importReview.file' : 'importReview.pasted')}>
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
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.groupHeader}>
            <Text style={styles.groupTitle}>{section.title}</Text>
            {section.key === 'new' && (
              <Pressable style={styles.all} accessibilityRole="button" onPress={toggleFresh}>
                <Text style={styles.allText}>{t(allFresh ? 'select.none' : 'select.all')}</Text>
              </Pressable>
            )}
          </View>
        )}
        renderItem={({ item }) => (
          <EntryRow
            index={item.index}
            name={item.name}
            detail={item.detail}
            selected={chosen.has(item.index)}
            onToggle={toggle}
          />
        )}
        renderSectionFooter={() => <View style={styles.groupEnd} />}
        ListFooterComponent={
          result.unreadable.length > 0 ? (
            <Section title={t('importReview.unreadable', { count: result.unreadable.length })}>
              <Card>
                {result.unreadable.map((path) => (
                  <Row key={path} title={path} leading={<Ionicons name="alert-circle-outline" size={22} color={colors.danger} />} />
                ))}
              </Card>
            </Section>
          ) : undefined
        }
      />
      <View style={styles.footer}>
        <Button
          title={chosen.size > 0 ? t('importReview.import', { count: chosen.size }) : t('recipes.noneSelected')}
          disabled={chosen.size === 0}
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

/** Memoized with plain values: a collection can have hundreds of recipes. */
const EntryRow = memo(function EntryRow({
  index,
  name,
  detail,
  selected,
  onToggle,
}: Omit<Entry, 'known'> & { selected: boolean; onToggle: (index: number) => void }) {
  const styles = useStyles();
  return (
    <Pressable
      style={styles.row}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={() => onToggle(index)}
    >
      <SelectionMark selected={selected} />
      <View style={styles.rowText}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </Pressable>
  );
});

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  muted: { color: colors.muted },
  content: { padding: spacing.l },
  groupEnd: { height: spacing.xl - spacing.xs },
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
    borderRadius: 16,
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
