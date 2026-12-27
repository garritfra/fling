import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, ShoppingSource, WithId } from '../../../../schema';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { formatAmount } from '../../../lib/units';
import { Button, Centered, Stepper } from '../../../ui/components';
import { showToast } from '../../../ui/messages';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useShoppingItems } from '../../shopping/api';
import { addCandidatesToShoppingList, useRecipes } from '../api';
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
  // Only for a single recipe: the servings chosen in the recipe view.
  const chosenServings = selected.length === 1 ? Number(servings) || undefined : undefined;
  return (
    <ShoppingChecklist
      householdId={household.id}
      personId={me.id}
      dishes={selected.map((recipe) => ({ key: recipe.id, recipe, servings: chosenServings }))}
      catalog={ingredients.data}
      onList={onList}
    />
  );
}

/** A recipe in the review step. */
export interface ShoppingDish {
  /** Unique in the review step: the meal plan can hold a recipe on two days. */
  key: string;
  recipe: WithId<Recipe>;
  /** Above the name, e.g. the day it is planned for. */
  label?: string;
  /** Instead of the base servings of the recipe. */
  servings?: number;
  /** Where the entries come from, if not from the recipe itself. */
  source?: ShoppingSource;
}

/** The review step itself. The meal plan uses it for its dishes. */
export function ShoppingChecklist({
  householdId,
  personId,
  dishes,
  catalog,
  onList,
  optional = false,
  onAdded,
}: {
  householdId: string;
  personId: string;
  dishes: ShoppingDish[];
  catalog: WithId<Ingredient>[];
  /** Note per item that is already open on the shopping list. */
  onList: Map<string, string>;
  /** Each dish can be left out as a whole, to shop for it later. */
  optional?: boolean;
  /** The dishes that were added, with the servings chosen for them. */
  onAdded?: (added: { key: string; servings: number }[]) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [servings, setServings] = useState<Record<string, number>>({});
  /** Deviations from the default (everything except pantry items is checked). */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  /** Dishes that are left out as a whole. */
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  /** The notes at the time of adding. Otherwise the new entries would immediately count as "already on the list". */
  const [onListWhenAdded, setOnListWhenAdded] = useState<Map<string, string> | null>(null);
  const notes = onListWhenAdded ?? onList;

  const servingsOf = (dish: ShoppingDish) => servings[dish.key] ?? dish.servings ?? dish.recipe.ext.servings;

  const groups = dishes
    .filter((dish) => !skipped[dish.key])
    .map((dish) => ({ dish, candidates: shoppingCandidates(dish.recipe, servingsOf(dish), catalog) }));
  const candidatesOf = (dish: ShoppingDish) => groups.find((group) => group.dish === dish)?.candidates ?? [];

  const id = (dish: ShoppingDish, candidate: ShoppingCandidate) => `${dish.key}:${candidate.key}`;
  const isChecked = (dish: ShoppingDish, candidate: ShoppingCandidate) =>
    toggled[id(dish, candidate)] ?? !candidate.pantryStaple;

  const count = groups.reduce(
    (sum, { dish, candidates }) => sum + candidates.filter((c) => isChecked(dish, c)).length,
    0,
  );

  function add() {
    setOnListWhenAdded(onList);
    addCandidatesToShoppingList(
      householdId,
      groups.map(({ dish, candidates }) => ({
        recipeId: dish.recipe.id,
        source: dish.source,
        candidates: candidates.filter((candidate) => isChecked(dish, candidate)),
      })),
      personId,
    );
    onAdded?.(groups.map(({ dish }) => ({ key: dish.key, servings: servingsOf(dish) })));
    showToast(t('recipeShopping.added', { count }));
    router.back();
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.muted}>{t('recipeShopping.hint')}</Text>
        {dishes.map((dish) => {
          const { recipe } = dish;
          const included = !skipped[dish.key];
          const candidates = candidatesOf(dish);
          return (
            <View key={dish.key} style={styles.group}>
              <View style={styles.groupHeader}>
                {optional && (
                  <Pressable
                    hitSlop={8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: included }}
                    accessibilityLabel={recipe.name}
                    onPress={() => setSkipped({ ...skipped, [dish.key]: included })}
                  >
                    <Ionicons
                      name={included ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={included ? colors.primary : colors.muted}
                    />
                  </Pressable>
                )}
                <View style={styles.groupTitle}>
                  {dish.label && <Text style={styles.muted}>{dish.label}</Text>}
                  <Text style={[styles.recipeName, !included && styles.unchecked]}>{recipe.name}</Text>
                  {included && <Text style={styles.muted}>{t('recipe.servings')}</Text>}
                </View>
                {included && (
                  <Stepper value={servingsOf(dish)} onChange={(value) => setServings({ ...servings, [dish.key]: value })} />
                )}
              </View>
              {included && candidates.length === 0 && <Text style={styles.muted}>{t('recipe.noIngredients')}</Text>}
              {candidates.map((candidate) => {
                const checked = isChecked(dish, candidate);
                const note = candidate.ingredientId ? notes.get(candidate.ingredientId) : undefined;
                return (
                  <Pressable
                    key={candidate.key}
                    style={styles.row}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    onPress={() => setToggled({ ...toggled, [id(dish, candidate)]: !checked })}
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
          );
        })}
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
    gap: spacing.m,
    marginBottom: spacing.s,
  },
  groupTitle: { flex: 1 },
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
