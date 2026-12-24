import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Recipe, WithId } from '../../../../schema';
import { ArticleSheet } from '../../../catalog/ArticleSheet';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { formatNumber } from '../../../lib/units';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Centered, Stepper } from '../../../ui/components';
import { confirm } from '../../../ui/confirm';
import { useLayout } from '../../../ui/layout';
import { ActionRows, MenuSheet, MoreButton, Sheet, afterClosing } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { deleteRecipes, useRecipes } from '../api';
import { formatDuration, parseDuration } from '../duration';
import { sourceHost } from '../importRecipe';
import { resolveIngredient } from '../resolve';
import { displayIngredient, scaleFactor } from '../scaling';
import { ingredientsByStep } from '../stepIngredients';

/** Room for ingredients and steps next to each other. */
const WIDE_CONTENT = 1040;
/** Width of the back button, edit and the menu in the header, including margins. */
const HEADER_BUTTONS = 176;

export function RecipeScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const recipes = useRecipes(household.id);
  const recipe = useLast(recipes.data.find((r) => r.id === id));

  if (!recipes.loaded) return null;
  if (!recipe) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('recipe.gone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return <RecipeView key={recipe.id} householdId={household.id} recipe={recipe} />;
}

function RecipeView({ householdId, recipe }: { householdId: string; recipe: WithId<Recipe> }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { wide } = useLayout();
  const { width } = useWindowDimensions();
  const catalog = useIngredients(householdId);
  // Only the display is scaled, the base servings of the recipe stay unchanged.
  const [chosenServings, setChosenServings] = useState<number | null>(null);
  /** Lines of the ingredients that are ticked off. Only for this visit. */
  const [ticked, setTicked] = useState<string[]>([]);
  const [openedArticle, setOpenedArticle] = useState<string | null>(null);
  const [menu, setMenu] = useState<'actions' | 'items' | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [titleBottom, setTitleBottom] = useState(Infinity);
  const [titleGone, setTitleGone] = useState(false);

  const base = recipe.ext.servings;
  const servings = chosenServings ?? base;
  const scaled = servings !== base;
  const factor = scaleFactor(servings, base);
  const lines = useMemo(() => recipe.ext.ingredients.map((entry) => displayIngredient(entry, factor)), [recipe, factor]);
  const items = useMemo(() => {
    const found = recipe.ext.ingredients.flatMap((entry) => resolveIngredient(entry, catalog.data) ?? []);
    return [...new Map(found.map((item) => [item.id, item])).values()];
  }, [recipe, catalog.data]);
  const usedIn = useMemo(() => ingredientsByStep(recipe, catalog.data), [recipe, catalog.data]);
  const steps = recipe.recipeInstructions;
  const source = recipe.isBasedOn;
  // The source is the address of a recipe page or free text ("Cookbook, p. 84").
  const sourceIsLink = source !== undefined && /^https?:\/\//i.test(source);
  const minutes = parseDuration(recipe.totalTime);

  const edit = () => router.push({ pathname: '/recipe-edit/[id]', params: { id: recipe.id } });
  const shop = () =>
    router.push({ pathname: '/recipe-shopping', params: { ids: recipe.id, servings: String(servings) } });

  function confirmDelete() {
    confirm({
      title: t('recipe.deleteTitle'),
      text: t('recipe.deleteText', { name: recipe.name }),
      action: t('common.delete'),
      onConfirm: () => {
        const undo = deleteRecipes(householdId, [recipe]);
        router.back();
        offerUndo(t('undo.deleted', { name: recipe.name }), undo);
      },
    });
  }

  const screenOptions = useMemo(
    () => ({
      title: recipe.name,
      // The name moves into the header once it has scrolled away.
      headerTitle:
        titleGone && Platform.OS === 'web'
          ? // Browsers do not keep a long title clear of the two buttons.
            () => (
              <Text style={[styles.headerTitle, { maxWidth: width - HEADER_BUTTONS }]} numberOfLines={1}>
                {recipe.name}
              </Text>
            )
          : titleGone
            ? recipe.name
            : '',
      headerRight: () => (
        <View style={styles.headerActions}>
          <Pressable
            style={styles.headerIcon}
            accessibilityRole="button"
            accessibilityLabel={t('recipe.edit')}
            onPress={() => router.push({ pathname: '/recipe-edit/[id]', params: { id: recipe.id } })}
          >
            <Ionicons name="pencil" size={22} color={colors.primary} />
          </Pressable>
          <MoreButton label={t('common.more', { name: recipe.name })} onPress={() => setMenu('actions')} />
        </View>
      ),
      ...(wide && {
        contentStyle: { backgroundColor: colors.background, paddingHorizontal: Math.max(0, (width - WIDE_CONTENT) / 2) },
      }),
    }),
    [titleGone, recipe.id, recipe.name, t, wide, width, colors, styles],
  );

  const servingsText = (count: number) =>
    count === 1 ? t('recipe.oneServing') : t('recipe.servingsCount', { amount: formatNumber(count, language) });

  const ingredientsPart = (
    <View style={wide && styles.ingredientsColumn}>
      <View style={styles.partHeader}>
        <Text style={styles.partTitle} accessibilityRole="header">
          {t('recipe.ingredients')}
        </Text>
        {lines.length > 0 && (
          <View style={styles.servings}>
            <Text style={styles.muted}>{t('recipe.servings')}</Text>
            <Stepper value={servings} onChange={setChosenServings} />
          </View>
        )}
      </View>
      {scaled && (
        <View style={styles.scaled}>
          <Text style={styles.scaledText}>{t('recipe.scaledFrom', { amount: servingsText(base) })}</Text>
          <Pressable accessibilityRole="button" hitSlop={14} onPress={() => setChosenServings(null)}>
            <Text style={styles.action}>{t('recipe.resetServings')}</Text>
          </Pressable>
        </View>
      )}
      {lines.length === 0 ? (
        <Text style={styles.muted}>{t('recipe.noIngredients')}</Text>
      ) : (
        <Card>
          {lines.map(({ amount, name, note }, index) => {
            const entry = recipe.ext.ingredients[index];
            const done = ticked.includes(entry.raw);
            return (
              <Pressable
                key={index}
                style={({ pressed }) => [styles.ingredient, pressed && styles.pressed]}
                accessibilityRole="checkbox"
                // Unlike `accessibilityState`, this also reaches screen readers in the browser.
                aria-checked={done}
                onPress={() => setTicked(done ? ticked.filter((raw) => raw !== entry.raw) : [...ticked, entry.raw])}
                // A shortcut to the item, which is also in the menu. If it no longer exists, the name in the line counts.
                onLongPress={() => setOpenedArticle(resolveIngredient(entry, catalog.data)?.id ?? entry.ingredientId)}
              >
                <Ionicons
                  name={done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={done ? colors.primary : colors.muted}
                />
                <Text style={[styles.ingredientText, done && styles.done]}>
                  {amount ? <Text style={styles.amount}>{amount} </Text> : null}
                  {name}
                  {note && <Text style={styles.muted}>, {note}</Text>}
                </Text>
              </Pressable>
            );
          })}
        </Card>
      )}
    </View>
  );

  const stepsPart = (
    <View style={wide && styles.stepsColumn}>
      <View style={styles.partHeader}>
        <Text style={styles.partTitle} accessibilityRole="header">
          {t('recipe.steps')}
        </Text>
      </View>
      {steps.length === 0 ? (
        <View style={styles.noSteps}>
          <Text style={styles.muted}>{t('recipe.addStepsHint')}</Text>
          <Button title={t('recipe.addSteps')} variant="secondary" onPress={edit} />
        </View>
      ) : (
        steps.map((step, index) => (
          <View key={index} style={styles.step}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{index + 1}</Text>
            </View>
            <View style={styles.stepBody}>
              <Text style={styles.stepText}>{step.text}</Text>
              {/* A single step uses everything, so the list above says it all. */}
              {steps.length > 1 && usedIn[index].length > 0 && (
                <View style={styles.uses}>
                  {usedIn[index].map((i) => (
                    <Text key={i} style={styles.use}>
                      {lines[i].amount ? <Text style={styles.useAmount}>{lines[i].amount} </Text> : null}
                      {lines[i].name}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          </View>
        ))
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={screenOptions} />
      <ScrollView
        contentContainerStyle={styles.content}
        scrollEventThrottle={32}
        onScroll={(event) => setTitleGone(event.nativeEvent.contentOffset.y > titleBottom)}
      >
        <View style={wide && recipe.image ? styles.introWide : undefined}>
          {recipe.image && <Image source={{ uri: recipe.image }} style={wide ? styles.imageWide : styles.image} />}
          <View
            style={[styles.intro, wide && styles.introText]}
            onLayout={({ nativeEvent: { layout } }) => setTitleBottom(layout.y + 48)}
          >
            <Text style={styles.title} accessibilityRole="header">
              {recipe.name}
            </Text>
            {(minutes !== undefined || source) && (
              <View style={styles.facts}>
                {minutes !== undefined && (
                  <View style={styles.fact}>
                    <Ionicons name="time-outline" size={18} color={colors.muted} />
                    <Text style={styles.factText}>{formatDuration(minutes)}</Text>
                  </View>
                )}
                {source && (
                  <Pressable
                    style={styles.fact}
                    disabled={!sourceIsLink}
                    hitSlop={12}
                    accessibilityRole={sourceIsLink ? 'link' : undefined}
                    onPress={() => Linking.openURL(source)}
                  >
                    <Ionicons
                      name={sourceIsLink ? 'open-outline' : 'book-outline'}
                      size={18}
                      color={sourceIsLink ? colors.primary : colors.muted}
                    />
                    <Text style={sourceIsLink ? styles.action : styles.factText}>
                      {sourceIsLink ? (sourceHost(source) ?? source) : source}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
            {recipe.description && (
              <Pressable
                disabled={expanded || wide}
                accessibilityRole={expanded || wide ? undefined : 'button'}
                accessibilityHint={expanded || wide ? undefined : t('recipe.showMore')}
                onPress={() => setExpanded(true)}
              >
                <Text style={styles.description} numberOfLines={expanded || wide ? undefined : 2}>
                  {recipe.description}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
        <View style={wide ? styles.columns : styles.stacked}>
          {ingredientsPart}
          {stepsPart}
        </View>
      </ScrollView>

      {(lines.length > 0 || steps.length > 0) && (
        <View style={styles.footer}>
          {recipe.ext.ingredients.length > 0 && (
            <Button
              title={t('recipe.shop')}
              variant={steps.length > 0 ? 'secondary' : 'primary'}
              style={styles.footerButton}
              onPress={shop}
            />
          )}
          {steps.length > 0 && (
            <Button
              title={t('cook.start')}
              style={styles.footerButton}
              onPress={() => router.push({ pathname: '/cook/[id]', params: { id: recipe.id, servings: String(servings) } })}
            />
          )}
        </View>
      )}

      {menu === 'actions' && (
        <MenuSheet
          title={recipe.name}
          onClose={() => setMenu(null)}
          actions={[
            { title: t('recipe.edit'), icon: 'pencil-outline', onPress: edit },
            {
              title: t('recipe.items'),
              detail: t('recipe.itemsDetail'),
              icon: 'pricetags-outline',
              chevron: true,
              disabled: items.length === 0,
              staysOpen: true,
              onPress: () => setMenu('items'),
            },
            { title: t('recipe.delete'), icon: 'trash-outline', danger: true, onPress: confirmDelete },
          ]}
        />
      )}
      {menu === 'items' && (
        <Sheet title={t('recipe.items')} subtitle={recipe.name} onBack={() => setMenu('actions')} onClose={() => setMenu(null)}>
          <ActionRows
            actions={items.map((item) => ({
              title: item.name,
              icon: 'pricetag-outline',
              chevron: true,
              onPress: () => {
                setMenu(null);
                afterClosing(() => setOpenedArticle(item.id));
              },
            }))}
          />
        </Sheet>
      )}
      {openedArticle && (
        <ArticleSheet householdId={householdId} ingredientId={openedArticle} onClose={() => setOpenedArticle(null)} />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  headerTitle: { fontSize: 18, fontWeight: '500', color: colors.text },
  headerActions: { flexDirection: 'row' },
  headerIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: spacing.xl },
  image: { width: '100%', height: 180, backgroundColor: colors.border },
  imageWide: { width: 380, height: 240, borderRadius: 16, backgroundColor: colors.border },
  introWide: { flexDirection: 'row', alignItems: 'center', gap: spacing.l, paddingLeft: spacing.l, paddingTop: spacing.xl },
  intro: { padding: spacing.l, gap: spacing.s },
  introText: { flex: 1 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.text },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.l, rowGap: spacing.s },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  factText: { fontSize: 15, color: colors.text },
  description: { fontSize: 15, lineHeight: 22, color: colors.muted },
  muted: { color: colors.muted },
  action: { fontSize: 15, fontWeight: '600', color: colors.primary },
  stacked: { paddingHorizontal: spacing.l, gap: spacing.xl },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl * 2, padding: spacing.l },
  ingredientsColumn: { width: 380 },
  stepsColumn: { flex: 1 },
  partHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, marginBottom: spacing.s },
  partTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  servings: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  scaled: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.m },
  scaledText: { fontSize: 15, color: colors.text },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, minHeight: 48, paddingHorizontal: spacing.l, paddingVertical: spacing.s },
  pressed: { opacity: 0.6 },
  ingredientText: { flex: 1, fontSize: 17, lineHeight: 23, color: colors.text },
  amount: { fontWeight: '700' },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  noSteps: { gap: spacing.m },
  step: { flexDirection: 'row', gap: spacing.m, marginBottom: spacing.xl },
  stepNumber: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  stepNumberText: { fontSize: 15, fontWeight: '700', color: colors.primaryText },
  stepBody: { flex: 1, gap: spacing.s },
  stepText: { fontSize: 17, lineHeight: 26, color: colors.text },
  uses: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  use: { fontSize: 15, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, overflow: 'hidden', paddingHorizontal: spacing.s, paddingVertical: spacing.xs },
  useAmount: { fontWeight: '700' },
  footerButton: { flex: 1 },
  footer: {
    flexDirection: 'row',
    gap: spacing.m,
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
}));
