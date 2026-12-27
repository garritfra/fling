import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text } from 'react-native';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Button, Centered } from '../../../ui/components';
import { createStyles } from '../../../ui/theme';
import { useRecipes } from '../../recipes/api';
import { ShoppingChecklist, type ShoppingDish } from '../../recipes/screens/RecipeShoppingScreen';
import { alreadyOnList } from '../../recipes/shopping';
import { useShoppingItems } from '../../shopping/api';
import { markShopped, usePlanState } from '../api';
import { shortDay } from '../dates';
import { servingsOf } from '../suggest';
import { dishesToShop } from '../view';

/**
 * From the plan to the shopping list: the review step of the recipes, for all dishes of the plan
 * that are not on the list yet, each for the people of its days.
 */
export function PlanShoppingScreen() {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { household, me, people } = useReadySession();
  const state = usePlanState(household.id, people.filter((person) => !person.removedAt).length);
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const shoppingItems = useShoppingItems(household.id);
  const onList = useMemo(() => alreadyOnList(shoppingItems.data, language), [shoppingItems.data, language]);
  /** Once added, the dishes are no longer open. The screen keeps what it showed until it has closed. */
  const [shown, setShown] = useState<ShoppingDish[] | null>(null);

  if (!state || !recipes.loaded || !ingredients.loaded) return null;
  const dishes =
    shown ??
    dishesToShop(state).flatMap((entry): ShoppingDish[] => {
      const recipe = recipes.data.find((candidate) => candidate.id === entry.recipeId);
      if (!recipe) return [];
      return [
        {
          key: entry.id,
          recipe,
          label: shortDay(entry.date, language),
          servings: servingsOf(state, entry),
          source: { type: 'mealPlan', mealPlanEntryId: entry.id, recipeId: recipe.id },
        },
      ];
    });

  if (dishes.length === 0) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('planShopping.none')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return (
    <ShoppingChecklist
      householdId={household.id}
      personId={me.id}
      dishes={dishes}
      catalog={ingredients.data}
      onList={onList}
      optional
      onAdded={(added) => {
        setShown(dishes);
        markShopped(
          household.id,
          added.map(({ key, servings }) => ({ entryId: key, servings })),
        );
      }}
    />
  );
}

const useStyles = createStyles((colors) => ({
  muted: { color: colors.muted },
}));
