import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, ToastAndroid, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, WithId } from '../../../../schema';
import { createIngredient, useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { normalizeName } from '../../../lib/catalog';
import { formatAmount } from '../../../lib/units';
import { Button, Centered, Stepper } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { addShoppingItems, useShoppingItems } from '../../shopping/api';
import { useRecipes } from '../api';
import { alreadyOnList, shoppingCandidates, type ShoppingCandidate } from '../shopping';

/**
 * Review step before the shopping list: ingredients of the chosen recipes with checkboxes. Users
 * deselect what they still have. Pantry items start deselected. Whatever is already open on the list
 * gets a note, but stays checked.
 */
export function RecipeShoppingScreen() {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { ids, servings } = useLocalSearchParams<{ ids: string; servings?: string }>();
  const { household, me } = useReadySession();
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const shoppingItems = useShoppingItems(household.id);

  const selected = useMemo(() => {
    const wanted = (ids ?? '').split(',').filter(Boolean);
    return wanted.flatMap((id) => recipes.data.filter((r) => r.id === id));
  }, [ids, recipes.data]);
  const onList = useMemo(() => alreadyOnList(shoppingItems.data, language), [shoppingItems.data, language]);

  if (!recipes.loaded || !ingredients.loaded) return null;
  if (selected.length === 0) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('recipes.noneSelected')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return (
    <Checklist
      householdId={household.id}
      personId={me.id}
      recipes={selected}
      catalog={ingredients.data}
      onList={onList}
      initialServings={Number(servings) || undefined}
    />
  );
}

function Checklist({
  householdId,
  personId,
  recipes,
  catalog,
  onList,
  initialServings,
}: {
  householdId: string;
  personId: string;
  recipes: WithId<Recipe>[];
  catalog: WithId<Ingredient>[];
  /** Note per item that is already open on the shopping list. */
  onList: Map<string, string>;
  /** Only for a single recipe: the servings chosen in the recipe view. */
  initialServings?: number;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [servings, setServings] = useState<Record<string, number>>({});
  /** Deviations from the default (everything except pantry items is checked). */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  /** The notes at the time of adding. Otherwise the new entries would immediately count as "already on the list". */
  const [onListWhenAdded, setOnListWhenAdded] = useState<Map<string, string> | null>(null);
  const notes = onListWhenAdded ?? onList;

  const servingsOf = (recipe: WithId<Recipe>) =>
    servings[recipe.id] ?? (recipes.length === 1 && initialServings ? initialServings : recipe.ext.servings);

  const groups = recipes.map((recipe) => ({
    recipe,
    candidates: shoppingCandidates(recipe, servingsOf(recipe), catalog),
  }));

  const id = (recipe: WithId<Recipe>, candidate: ShoppingCandidate) => `${recipe.id}:${candidate.key}`;
  const isChecked = (recipe: WithId<Recipe>, candidate: ShoppingCandidate) =>
    toggled[id(recipe, candidate)] ?? !candidate.pantryStaple;

  const count = groups.reduce(
    (sum, { recipe, candidates }) => sum + candidates.filter((c) => isChecked(recipe, c)).length,
    0,
  );

  function add() {
    setOnListWhenAdded(onList);
    // Items that no longer exist (deleted) are created again here, once per name.
    const created = new Map<string, string>();
    const idFor = (candidate: ShoppingCandidate) => {
      if (candidate.ingredientId) return candidate.ingredientId;
      const key = normalizeName(candidate.name);
      const id = created.get(key) ?? createIngredient(householdId, candidate.name);
      created.set(key, id);
      return id;
    };
    // One entry per ingredient and recipe. They are only combined when the shopping list is displayed.
    for (const { recipe, candidates } of groups) {
      const items = candidates
        .filter((candidate) => isChecked(recipe, candidate))
        .map((candidate) => ({ ingredientId: idFor(candidate), amount: candidate.amount, unit: candidate.unit }));
      if (items.length > 0) addShoppingItems(householdId, items, { type: 'recipe', recipeId: recipe.id }, personId);
    }
    if (Platform.OS === 'android') {
      ToastAndroid.show(t('recipeShopping.added', { count }), ToastAndroid.SHORT);
    }
    router.back();
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.muted}>{t('recipeShopping.hint')}</Text>
        {groups.map(({ recipe, candidates }) => (
          <View key={recipe.id} style={styles.group}>
            <View style={styles.groupHeader}>
              <View style={styles.groupTitle}>
                <Text style={styles.recipeName}>{recipe.name}</Text>
                <Text style={styles.muted}>{t('recipe.servings')}</Text>
              </View>
              <Stepper value={servingsOf(recipe)} onChange={(value) => setServings({ ...servings, [recipe.id]: value })} />
            </View>
            {candidates.length === 0 && <Text style={styles.muted}>{t('recipe.noIngredients')}</Text>}
            {candidates.map((candidate) => {
              const checked = isChecked(recipe, candidate);
              const note = candidate.ingredientId ? notes.get(candidate.ingredientId) : undefined;
              return (
                <Pressable
                  key={candidate.key}
                  style={styles.row}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  onPress={() => setToggled({ ...toggled, [id(recipe, candidate)]: !checked })}
                >
                  <Ionicons
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={24}
                    color={checked ? colors.primary : colors.muted}
                  />
                  <View style={styles.rowText}>
                    <Text style={[styles.name, !checked && styles.unchecked]}>{candidate.name}</Text>
                    {note && <Text style={styles.note}>{note}</Text>}
                  </View>
                  {candidate.pantryStaple && <Text style={styles.tag}>{t('items.pantry')}</Text>}
                  {candidate.amount !== undefined && candidate.unit && (
                    <Text style={styles.amount}>{formatAmount(candidate.amount, candidate.unit, language)}</Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={t('recipeShopping.add', { count })}
          disabled={count === 0}
          onPress={add}
        />
      </View>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: spacing.xl },
  muted: { color: colors.muted },
  group: { marginTop: spacing.xl, gap: spacing.xs },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.s,
  },
  groupTitle: { flex: 1, marginRight: spacing.m },
  recipeName: { fontSize: 19, fontWeight: '700', color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  note: { fontSize: 13, color: colors.muted, marginTop: 2 },
  unchecked: { color: colors.muted },
  tag: { fontSize: 13, color: colors.muted },
  amount: { fontSize: 15, color: colors.muted },
  footer: {
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
}));
