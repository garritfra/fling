import Ionicons from '@expo/vector-icons/Ionicons';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { HowToStep, Ingredient, Recipe, WithId } from '../../../../schema';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { Button, Centered } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useRecipes } from '../api';
import { displayIngredient, scaleFactor } from '../scaling';
import { ingredientsByStep } from '../stepIngredients';

/** Cooking mode: one step per screen, large text, the display stays on, swipe to the next step. */
export function CookModeScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id, servings } = useLocalSearchParams<{ id: string; servings?: string }>();
  const { household } = useReadySession();
  const recipes = useRecipes(household.id);
  const ingredients = useIngredients(household.id);
  const recipe = useLast(recipes.data.find((r) => r.id === id));

  if (!recipes.loaded) return null;
  if (!recipe || recipe.recipeInstructions.length === 0) {
    return (
      <Centered>
        <Text style={styles.muted}>{recipe ? t('recipe.noSteps') : t('recipe.gone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return (
    <CookMode
      key={recipe.id}
      recipe={recipe}
      catalog={ingredients.data}
      factor={scaleFactor(Number(servings) || recipe.ext.servings, recipe.ext.servings)}
    />
  );
}

function CookMode({ recipe, catalog, factor }: { recipe: WithId<Recipe>; catalog: WithId<Ingredient>[]; factor: number }) {
  const colors = useColors();
  const styles = useStyles();
  useKeepAwake();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<HowToStep>>(null);
  const [index, setIndex] = useState(0);

  const steps = recipe.recipeInstructions;
  const linked = useMemo(() => ingredientsByStep(recipe, catalog), [recipe, catalog]);
  const last = index === steps.length - 1;

  function goTo(next: number) {
    list.current?.scrollToIndex({ index: next, animated: true });
    setIndex(next);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable hitSlop={12} accessibilityLabel={t('cook.exit')} onPress={() => router.back()}>
          <Ionicons name="close" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.progressText}>
          {t('cook.progress', { step: index + 1, total: steps.length })}
        </Text>
        <View style={styles.headerSpacer} />
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressBar, { width: `${((index + 1) / steps.length) * 100}%` }]} />
      </View>

      <FlatList
        ref={list}
        data={steps}
        keyExtractor={(_, i) => String(i)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        // The page width is fixed, scrollToIndex needs this.
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        scrollEventThrottle={32}
        onScroll={(event) => {
          const page = Math.round(event.nativeEvent.contentOffset.x / width);
          if (page !== index && page >= 0 && page < steps.length) setIndex(page);
        }}
        renderItem={({ item, index: step }) => (
          <ScrollView style={{ width }} contentContainerStyle={styles.page}>
            {linked[step].length > 0 && (
              <View style={styles.ingredients}>
                {linked[step].map((ingredientIndex) => {
                  const { amount, name } = displayIngredient(recipe.ext.ingredients[ingredientIndex], factor);
                  return (
                    <Text key={ingredientIndex} style={styles.ingredient}>
                      {amount ? <Text style={styles.amount}>{amount} </Text> : null}
                      {name}
                    </Text>
                  );
                })}
              </View>
            )}
            <Text style={styles.stepText}>{item.text}</Text>
          </ScrollView>
        )}
      />

      <View style={styles.footer}>
        <Button
          title={t('common.back')}
          variant="secondary"
          disabled={index === 0}
          style={styles.footerButton}
          onPress={() => goTo(index - 1)}
        />
        <Button
          title={last ? t('common.done') : t('common.next')}
          style={styles.footerButton}
          onPress={() => (last ? router.back() : goTo(index + 1))}
        />
      </View>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  muted: { color: colors.muted },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
  },
  headerSpacer: { width: 28 },
  progressText: { fontSize: 16, fontWeight: '600', color: colors.muted },
  progressTrack: { height: 4, backgroundColor: colors.border },
  progressBar: { height: 4, backgroundColor: colors.primary },
  page: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: spacing.xl, gap: spacing.xl },
  ingredients: { backgroundColor: colors.surface, borderRadius: 16, padding: spacing.l, gap: spacing.s },
  ingredient: { fontSize: 19, color: colors.text },
  amount: { fontWeight: '700' },
  stepText: { fontSize: 26, lineHeight: 37, color: colors.text },
  footer: { flexDirection: 'row', gap: spacing.m, padding: spacing.l },
  footerButton: { flex: 1 },
}));
