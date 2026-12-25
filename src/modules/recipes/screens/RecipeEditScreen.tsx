import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Centered } from '../../../ui/components';
import { createStyles } from '../../../ui/theme';
import { createDraft, createRecipe, deleteRecipes, updateRecipe, useRecipes } from '../api';
import { emptyRecipe } from '../editor';
import { buildDraftRecipe } from '../importRecipe';
import { setPendingImport } from '../pendingImport';
import type { ImportResult } from '../recipeFiles';
import { ImportSheet } from './ImportSheet';
import { RecipeForm } from './RecipeForm';

/**
 * Create a recipe. The main way is typing: the recipe does not come from outside and is saved
 * directly, without a draft. Importing is the secondary way from the empty form.
 */
export function RecipeNewScreen() {
  const { household } = useReadySession();
  /** What another app shared with Fling, see `LinkOpener`. */
  const { import: shared } = useLocalSearchParams<{ import?: string }>();
  const ingredients = useIngredients(household.id);
  const [importOpen, setImportOpen] = useState(!!shared);

  function imported(result: ImportResult, url?: string) {
    setImportOpen(false);
    if (result.recipes.length > 1) {
      setPendingImport(result);
      router.replace('/recipe-import');
      return;
    }
    const [{ recipe, leftOut }] = result.recipes;
    // A single recipe from outside starts as a draft and is only saved after the review.
    const id = createDraft(
      household.id,
      buildDraftRecipe(recipe, ingredients.data),
      url ? { type: 'url', url } : { type: 'file', ...(result.fileName ? { name: result.fileName } : {}) },
      leftOut,
    );
    router.replace({ pathname: '/recipe-draft/[id]', params: { id } });
  }

  if (!ingredients.loaded) return null;
  return (
    <>
      <RecipeForm
        householdId={household.id}
        base={emptyRecipe}
        catalog={ingredients.data}
        autoFocusName={!shared}
        onImport={() => setImportOpen(true)}
        onSave={(recipe) => {
          const id = createRecipe(household.id, recipe);
          router.replace({ pathname: '/recipe/[id]', params: { id } });
        }}
      />
      {importOpen && <ImportSheet initialText={shared} onClose={() => setImportOpen(false)} onImported={imported} />}
    </>
  );
}

export function RecipeEditScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const recipe = useLast(recipes.data.find((r) => r.id === id));

  if (!recipes.loaded || !ingredients.loaded) return null;
  if (!recipe) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('recipe.gone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return (
    <RecipeForm
      key={recipe.id}
      householdId={household.id}
      base={recipe}
      catalog={ingredients.data}
      onSave={(changed) => {
        updateRecipe(household.id, recipe, changed);
        router.back();
      }}
      danger={{
        title: t('recipe.delete'),
        question: t('recipe.deleteTitle'),
        detail: t('recipe.deleteText', { name: recipe.name }),
        confirm: t('common.delete'),
        onConfirm: () => {
          const undo = deleteRecipes(household.id, [recipe]);
          // Back to the list: the recipe view underneath no longer exists either.
          router.dismissAll();
          offerUndo(t('undo.deleted', { name: recipe.name }), undo);
        },
      }}
    />
  );
}

const useStyles = createStyles((colors) => ({ muted: { color: colors.muted } }));
