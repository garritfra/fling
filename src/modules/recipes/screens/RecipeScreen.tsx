import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, WithId } from '../../../../schema';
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
import { displayIngredient, scaleFactor, type DisplayIngredient } from '../scaling';
import { ingredientsByStep } from '../stepIngredients';
import { ExportSheet } from './ExportSheet';

/** Width of the back button, share, edit and the menu in the header, including margins. */
const HEADER_BUTTONS = 224;

type IngredientEntry = Recipe['ext']['ingredients'][number];

export function RecipeScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id, servings } = useLocalSearchParams<{ id: string; servings?: string }>();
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
  return (
    <RecipeView key={recipe.id} householdId={household.id} recipe={recipe} plannedServings={Number(servings) || undefined} />
  );
}

function RecipeView({
  householdId,
  recipe,
  plannedServings,
}: {
  householdId: string;
  recipe: WithId<Recipe>;
  /** Opened from the meal plan: the servings it is planned for. */
  plannedServings?: number;
}) {
  const styles = useStyles();
  const { wide } = useLayout();
  const catalog = useIngredients(householdId);
  // Only the display is scaled, the base servings of the recipe stay unchanged.
  const [chosenServings, setChosenServings] = useState<number | null>(plannedServings ?? null);
  const [openedArticle, setOpenedArticle] = useState<string | null>(null);
  /** The menu, or right away what the share button opens. */
  const [menu, setMenu] = useState<'actions' | 'share' | null>(null);
  const openMenu = useCallback(() => setMenu('actions'), []);
  const openShare = useCallback(() => setMenu('share'), []);
  const [titleBottom, setTitleBottom] = useState(Infinity);
  const [titleGone, setTitleGone] = useState(false);

  const servings = chosenServings ?? recipe.ext.servings;
  const factor = scaleFactor(servings, recipe.ext.servings);
  const lines = useMemo(() => recipe.ext.ingredients.map((entry) => displayIngredient(entry, factor)), [recipe, factor]);
  const params = { id: recipe.id, servings: String(servings) };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <RecipeHeader recipe={recipe} showName={titleGone} onShare={openShare} onMenu={openMenu} />
      <ScrollView
        contentContainerStyle={styles.content}
        scrollEventThrottle={32}
        onScroll={(event) => setTitleGone(event.nativeEvent.contentOffset.y > titleBottom)}
      >
        <Intro recipe={recipe} onTitleBottom={setTitleBottom} />
        <View style={wide ? styles.columns : styles.stacked}>
          <Ingredients
            recipe={recipe}
            lines={lines}
            servings={servings}
            onServings={setChosenServings}
            // If the item no longer exists, the name in the line counts.
            onOpenItem={(entry) => setOpenedArticle(resolveIngredient(entry, catalog.data)?.id ?? entry.ingredientId)}
          />
          <Steps recipe={recipe} lines={lines} catalog={catalog.data} />
        </View>
      </ScrollView>

      <Footer
        onShop={
          lines.length > 0
            ? () => router.push({ pathname: '/recipe-shopping', params: { ids: recipe.id, servings: params.servings } })
            : undefined
        }
        onCook={recipe.recipeInstructions.length > 0 ? () => router.push({ pathname: '/cook/[id]', params }) : undefined}
      />

      {menu === 'share' && <ExportSheet recipes={[recipe]} onClose={() => setMenu(null)} />}
      {menu === 'actions' && (
        <RecipeMenu
          householdId={householdId}
          recipe={recipe}
          catalog={catalog.data}
          onOpenItem={setOpenedArticle}
          onClose={() => setMenu(null)}
        />
      )}
      {openedArticle && (
        <ArticleSheet householdId={householdId} ingredientId={openedArticle} onClose={() => setOpenedArticle(null)} />
      )}
    </SafeAreaView>
  );
}

const editRecipe = (id: string) => router.push({ pathname: '/recipe-edit/[id]', params: { id } });

/** Share, edit and menu, no matter how long the recipe is. The name moves here once it has scrolled away. */
function RecipeHeader({
  recipe,
  showName,
  onShare,
  onMenu,
}: {
  recipe: WithId<Recipe>;
  showName: boolean;
  onShare: () => void;
  onMenu: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { wide, twoColumns } = useLayout();
  const { paddingHorizontal } = twoColumns;
  const { width } = useWindowDimensions();
  const { id, name } = recipe;

  const options = useMemo(() => {
    const webTitle = () => (
      <Text style={[styles.headerTitle, { maxWidth: width - HEADER_BUTTONS }]} numberOfLines={1}>
        {name}
      </Text>
    );
    const shownName = showName ? name : '';
    return {
      title: name,
      // Browsers do not keep a long title clear of the buttons.
      headerTitle: showName && Platform.OS === 'web' ? webTitle : shownName,
      headerRight: () => (
        <View style={styles.headerActions}>
          <Pressable
            style={styles.headerIcon}
            accessibilityRole="button"
            accessibilityLabel={t('export.title')}
            onPress={onShare}
          >
            <Ionicons name="share-social-outline" size={22} color={colors.primary} />
          </Pressable>
          <Pressable
            style={styles.headerIcon}
            accessibilityRole="button"
            accessibilityLabel={t('recipe.edit')}
            onPress={() => editRecipe(id)}
          >
            <Ionicons name="pencil" size={22} color={colors.primary} />
          </Pressable>
          <MoreButton label={t('common.more', { name })} onPress={onMenu} />
        </View>
      ),
      ...(wide && { contentStyle: { backgroundColor: colors.background, paddingHorizontal } }),
    };
  }, [id, name, showName, onShare, onMenu, t, wide, paddingHorizontal, width, colors, styles]);

  return <Stack.Screen options={options} />;
}

/** What helps to decide: image, name, time, source and description. */
export function Intro({ recipe, onTitleBottom }: { recipe: Recipe; onTitleBottom: (y: number) => void }) {
  const styles = useStyles();
  const { wide } = useLayout();
  return (
    <View style={wide && recipe.image ? styles.introWide : undefined}>
      {recipe.image && <Image source={{ uri: recipe.image }} style={wide ? styles.imageWide : styles.image} />}
      <View
        style={[styles.intro, wide && styles.introText]}
        onLayout={({ nativeEvent: { layout } }) => onTitleBottom(layout.y + 48)}
      >
        <Text style={styles.title} accessibilityRole="header">
          {recipe.name}
        </Text>
        <Facts recipe={recipe} />
        {recipe.description && <Description text={recipe.description} clamped={!wide} />}
      </View>
    </View>
  );
}

function Facts({ recipe }: { recipe: Recipe }) {
  const colors = useColors();
  const styles = useStyles();
  const minutes = parseDuration(recipe.totalTime);
  if (minutes === undefined && !recipe.isBasedOn) return null;
  return (
    <View style={styles.facts}>
      {minutes !== undefined && (
        <View style={styles.fact}>
          <Ionicons name="time-outline" size={18} color={colors.muted} />
          <Text style={styles.factText}>{formatDuration(minutes)}</Text>
        </View>
      )}
      {recipe.isBasedOn && <Source source={recipe.isBasedOn} />}
    </View>
  );
}

/** The address of a recipe page or free text ("Cookbook, p. 84"). */
function Source({ source }: { source: string }) {
  const colors = useColors();
  const styles = useStyles();
  if (!/^https?:\/\//i.test(source)) {
    return (
      <View style={styles.fact}>
        <Ionicons name="book-outline" size={18} color={colors.muted} />
        <Text style={styles.factText}>{source}</Text>
      </View>
    );
  }
  return (
    <Pressable style={styles.fact} hitSlop={12} accessibilityRole="link" onPress={() => Linking.openURL(source)}>
      <Ionicons name="open-outline" size={18} color={colors.primary} />
      <Text style={styles.action}>{sourceHost(source) ?? source}</Text>
    </Pressable>
  );
}

/** `clamped`: two lines until it is tapped, so that the ingredients are not pushed down. */
function Description({ text, clamped }: { text: string; clamped: boolean }) {
  const { t } = useI18n();
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  if (!clamped || expanded) return <Text style={styles.description}>{text}</Text>;
  return (
    <Pressable accessibilityRole="button" accessibilityHint={t('recipe.showMore')} onPress={() => setExpanded(true)}>
      <Text style={styles.description} numberOfLines={2}>
        {text}
      </Text>
    </Pressable>
  );
}

function PartHeader({ title, children }: { title: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.partHeader}>
      <Text style={styles.partTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Ingredients({
  recipe,
  lines,
  servings,
  onServings,
  onOpenItem,
}: {
  recipe: Recipe;
  lines: DisplayIngredient[];
  servings: number;
  /** `null`: back to the servings of the recipe. */
  onServings: (servings: number | null) => void;
  /** Missing for a recipe that is not in the household. */
  onOpenItem?: (entry: IngredientEntry) => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { wide } = useLayout();
  /** Lines of the ingredients that are ticked off. Only for this visit. */
  const [ticked, setTicked] = useState<string[]>([]);
  const base = recipe.ext.servings;
  const baseText =
    base === 1 ? t('recipe.oneServing') : t('recipe.servingsCount', { amount: formatNumber(base, language) });

  if (lines.length === 0) {
    return (
      <View style={wide && styles.ingredientsColumn}>
        <PartHeader title={t('recipe.ingredients')} />
        <Text style={styles.muted}>{t('recipe.noIngredients')}</Text>
      </View>
    );
  }
  return (
    <View style={wide && styles.ingredientsColumn}>
      <PartHeader title={t('recipe.ingredients')}>
        <View style={styles.servings}>
          <Text style={styles.muted}>{t('recipe.servings')}</Text>
          <Stepper value={servings} onChange={onServings} />
        </View>
      </PartHeader>
      {servings !== base && (
        <View style={styles.scaled}>
          <Text style={styles.scaledText}>{t('recipe.scaledFrom', { amount: baseText })}</Text>
          <Pressable accessibilityRole="button" hitSlop={14} onPress={() => onServings(null)}>
            <Text style={styles.action}>{t('recipe.resetServings')}</Text>
          </Pressable>
        </View>
      )}
      <Card>
        {recipe.ext.ingredients.map((entry, index) => {
          const done = ticked.includes(entry.raw);
          return (
            <IngredientRow
              key={index}
              line={lines[index]}
              done={done}
              onPress={() => setTicked(done ? ticked.filter((raw) => raw !== entry.raw) : [...ticked, entry.raw])}
              onLongPress={onOpenItem && (() => onOpenItem(entry))}
            />
          );
        })}
      </Card>
    </View>
  );
}

function IngredientRow({
  line: { amount, name, note },
  done,
  onPress,
  onLongPress,
}: {
  line: DisplayIngredient;
  done: boolean;
  onPress: () => void;
  /** A shortcut to the item, which is also in the menu. */
  onLongPress?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      style={({ pressed }) => [styles.ingredient, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      // Unlike `accessibilityState`, this also reaches screen readers in the browser.
      aria-checked={done}
      onPress={onPress}
      onLongPress={onLongPress}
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
}

export function Steps({
  recipe,
  lines,
  catalog,
}: {
  recipe: WithId<Recipe>;
  lines: DisplayIngredient[];
  catalog: WithId<Ingredient>[];
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { wide } = useLayout();
  const steps = recipe.recipeInstructions;
  const usedIn = useMemo(() => ingredientsByStep(recipe, catalog), [recipe, catalog]);
  return (
    <View style={wide && styles.stepsColumn}>
      <PartHeader title={t('recipe.steps')} />
      {steps.length === 0 && (
        <View style={styles.noSteps}>
          <Text style={styles.muted}>{t('recipe.addStepsHint')}</Text>
          <Button title={t('recipe.addSteps')} variant="secondary" onPress={() => editRecipe(recipe.id)} />
        </View>
      )}
      {steps.map((step, index) => (
        <View key={index} style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>{index + 1}</Text>
          </View>
          <View style={styles.stepBody}>
            <Text style={styles.stepText}>{step.text}</Text>
            {/* A single step uses everything, so the list above says it all. */}
            {steps.length > 1 && <StepIngredients lines={usedIn[index].map((i) => lines[i])} />}
          </View>
        </View>
      ))}
    </View>
  );
}

function StepIngredients({ lines }: { lines: DisplayIngredient[] }) {
  const styles = useStyles();
  if (lines.length === 0) return null;
  return (
    <View style={styles.uses}>
      {lines.map(({ amount, name }, index) => (
        <Text key={index} style={styles.use}>
          {amount ? <Text style={styles.useAmount}>{amount} </Text> : null}
          {name}
        </Text>
      ))}
    </View>
  );
}

/** Only offers what is possible: without steps there is nothing to cook, without ingredients nothing to buy. */
function Footer({ onShop, onCook }: { onShop?: () => void; onCook?: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  if (!onShop && !onCook) return null;
  return (
    <View style={styles.footer}>
      {onShop && (
        <Button
          title={t('recipe.shop')}
          variant={onCook ? 'secondary' : 'primary'}
          style={styles.footerButton}
          onPress={onShop}
        />
      )}
      {onCook && <Button title={t('cook.start')} style={styles.footerButton} onPress={onCook} />}
    </View>
  );
}

function RecipeMenu({
  householdId,
  recipe,
  catalog,
  onOpenItem,
  onClose,
}: {
  householdId: string;
  recipe: WithId<Recipe>;
  catalog: WithId<Ingredient>[];
  onOpenItem: (ingredientId: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { household } = useReadySession();
  /** The items of the ingredients as a step of their own. */
  const [choosingItem, setChoosingItem] = useState(false);
  const [exporting, setExporting] = useState(false);
  const items = useMemo(() => {
    const found = recipe.ext.ingredients.flatMap((entry) => resolveIngredient(entry, catalog) ?? []);
    return [...new Map(found.map((item) => [item.id, item])).values()];
  }, [recipe, catalog]);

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

  if (exporting) return <ExportSheet recipes={[recipe]} onBack={() => setExporting(false)} onClose={onClose} />;
  if (choosingItem) {
    return (
      <Sheet title={t('recipe.items')} subtitle={recipe.name} onBack={() => setChoosingItem(false)} onClose={onClose}>
        <ActionRows
          actions={items.map((item) => ({
            title: item.name,
            icon: 'pricetag-outline',
            chevron: true,
            onPress: () => {
              onClose();
              afterClosing(() => onOpenItem(item.id));
            },
          }))}
        />
      </Sheet>
    );
  }
  return (
    <MenuSheet
      title={recipe.name}
      onClose={onClose}
      actions={[
        { title: t('recipe.edit'), icon: 'pencil-outline', onPress: () => editRecipe(recipe.id) },
        {
          title: t('export.title'),
          icon: 'share-social-outline',
          chevron: true,
          staysOpen: true,
          onPress: () => setExporting(true),
        },
        {
          title: t('recipe.items'),
          detail: t('recipe.itemsDetail'),
          icon: 'pricetags-outline',
          chevron: true,
          disabled: items.length === 0,
          staysOpen: true,
          onPress: () => setChoosingItem(true),
        },
        // What the meal plan knows about the dish is a screen of that module.
        ...(household.activeModules.includes('mealplan')
          ? [
              {
                title: t('dish.title'),
                detail: t('dish.menuDetail'),
                icon: 'calendar-outline' as const,
                chevron: true,
                onPress: () => router.push({ pathname: '/plan-dish/[id]', params: { id: recipe.id } }),
              },
            ]
          : []),
        { title: t('recipe.delete'), icon: 'trash-outline', danger: true, onPress: confirmDelete },
      ]}
    />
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
