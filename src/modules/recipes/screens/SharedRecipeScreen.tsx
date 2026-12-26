import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SharedRecipe } from '../../../../schema';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLoaded } from '../../../core/useLoaded';
import { useI18n } from '../../../i18n';
import { serverErrorText } from '../../../lib/serverErrors';
import { offerUndo } from '../../../lib/undo';
import { Button, Centered } from '../../../ui/components';
import { useLayout } from '../../../ui/layout';
import { showToast } from '../../../ui/messages';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { importRecipes, planSharedRecipe, useRecipes } from '../api';
import { sourceHost } from '../importRecipe';
import { displayIngredient, scaleFactor } from '../scaling';
import { loadSharedRecipe } from '../shareApi';
import { findSaved } from '../sharing';
import { Ingredients, Intro, Steps } from './RecipeScreen';

/** Where the link of a shared recipe leads: the whole recipe to read, and one button to save it. */
export function SharedRecipeScreen() {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const { loaded, retry } = useLoaded(loadSharedRecipe, id);

  const shared = loaded?.recipe;
  // Decided once, otherwise saving would look like it had been there before.
  const [saved, setSaved] = useState<string | null>();
  if (saved === undefined && shared && recipes.loaded) setSaved(findSaved(id, shared, recipes.data)?.id ?? null);
  useEffect(() => {
    if (!saved) return;
    showToast(t('shared.known'));
    router.replace({ pathname: '/recipe/[id]', params: { id: saved } });
  }, [saved, t]);

  if (loaded?.problem) {
    return (
      <Centered>
        <Text style={styles.problem}>{loaded.problem === 'gone' ? t('shared.gone') : serverErrorText(loaded.error)}</Text>
        {loaded.problem === 'gone' ? (
          <Button title={t('common.close')} variant="secondary" onPress={() => router.dismissTo('/')} />
        ) : (
          <Button title={t('crash.retry')} onPress={retry} />
        )}
      </Centered>
    );
  }
  if (!shared || saved !== null || !ingredients.loaded) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  return <SharedRecipeView id={id} shared={shared} />;
}

function SharedRecipeView({ id, shared }: { id: string; shared: SharedRecipe }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { wide } = useLayout();
  const { household, households } = useReadySession();
  const catalog = useIngredients(household.id).data;
  // Decided once: saving creates the items that the plan contains.
  const [plan] = useState(() => planSharedRecipe(household.id, shared, catalog));
  const recipe = useMemo(() => ({ ...plan.recipes[0], id, createdAt: { toMillis: () => 0 } }), [plan, id]);
  const items = useMemo(() => [...catalog, ...plan.items], [catalog, plan]);
  const [chosenServings, setChosenServings] = useState<number | null>(null);
  const servings = chosenServings ?? recipe.ext.servings;
  const factor = scaleFactor(servings, recipe.ext.servings);
  const lines = useMemo(() => recipe.ext.ingredients.map((entry) => displayIngredient(entry, factor)), [recipe, factor]);
  const host = sourceHost(shared.source);

  function save() {
    const { ids, undo } = importRecipes(household.id, plan);
    router.replace({ pathname: '/recipe/[id]', params: { id: ids[0] } });
    offerUndo(t('shared.saved', { name: household.name }), () => {
      undo();
      // The recipe that was just opened no longer exists.
      router.dismissTo('/recipes');
    });
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Intro recipe={recipe} onTitleBottom={() => {}} />
        <View style={wide ? styles.columns : styles.stacked}>
          <Ingredients recipe={recipe} lines={lines} servings={servings} onServings={setChosenServings} />
          {shared.steps.length > 0 ? (
            <Steps recipe={recipe} lines={lines} catalog={items} />
          ) : (
            host && (
              <Button
                title={t('shared.original', { host })}
                variant="secondary"
                onPress={() => void Linking.openURL(shared.source!)}
              />
            )
          )}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button title={households.length > 1 ? t('shared.saveIn', { name: household.name }) : t('shared.save')} onPress={save} />
      </View>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xl },
  stacked: { paddingHorizontal: spacing.l, gap: spacing.xl },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl * 2, padding: spacing.l },
  problem: { fontSize: 16, lineHeight: 23, textAlign: 'center', color: colors.muted },
  footer: { padding: spacing.l, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
}));
