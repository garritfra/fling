import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { Button, Centered } from '../../../ui/components';
import { colors } from '../../../ui/theme';
import { createRecipe, updateRecipe, useRecipes } from '../api';
import { emptyRecipe } from '../editor';
import { RecipeForm } from './RecipeForm';

/** Rezept von Hand anlegen. Es kommt nicht von außen und wird ohne Entwurf direkt gespeichert. */
export function RecipeNewScreen() {
  const { household } = useReadySession();
  const ingredients = useIngredients(household.id);

  if (!ingredients.loaded) return null;
  return (
    <RecipeForm
      householdId={household.id}
      base={emptyRecipe}
      catalog={ingredients.data}
      saveTitle="Rezept speichern"
      onSave={(recipe) => {
        const id = createRecipe(household.id, recipe);
        router.replace({ pathname: '/recipe/[id]', params: { id } });
      }}
    />
  );
}

export function RecipeEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const recipe = useLast(recipes.data.find((r) => r.id === id));

  if (!recipes.loaded || !ingredients.loaded) return null;
  if (!recipe) {
    return (
      <Centered>
        <Text style={styles.muted}>Dieses Rezept gibt es nicht mehr.</Text>
        <Button title="Zurück" variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return (
    <RecipeForm
      key={recipe.id}
      householdId={household.id}
      base={recipe}
      catalog={ingredients.data}
      saveTitle="Änderungen speichern"
      onSave={(changed) => {
        updateRecipe(household.id, recipe, changed);
        router.back();
      }}
    />
  );
}

const styles = StyleSheet.create({ muted: { color: colors.muted } });
