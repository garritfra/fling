import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { HowToStep, Ingredient, Recipe, WithId } from '../../../../schema';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { Button, Centered } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useRecipes } from '../api';
import { displayIngredient, scaleFactor } from '../scaling';
import { ingredientsByStep } from '../stepIngredients';

/** Kochmodus: ein Schritt pro Bildschirm, große Schrift, Display bleibt an, Wischen zum nächsten Schritt. */
export function CookModeScreen() {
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
        <Text style={styles.muted}>{recipe ? 'Dieses Rezept hat keine Schritte.' : 'Dieses Rezept gibt es nicht mehr.'}</Text>
        <Button title="Zurück" variant="secondary" onPress={() => router.back()} />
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
        <Pressable hitSlop={12} accessibilityLabel="Kochmodus beenden" onPress={() => router.back()}>
          <Ionicons name="close" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.progressText}>
          Schritt {index + 1} von {steps.length}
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
        // Seitenbreite steht fest – nötig für scrollToIndex.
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
          title="Zurück"
          variant="secondary"
          disabled={index === 0}
          style={styles.footerButton}
          onPress={() => goTo(index - 1)}
        />
        <Button
          title={last ? 'Fertig' : 'Weiter'}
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
  page: { padding: spacing.xl, gap: spacing.xl },
  ingredients: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.l, gap: spacing.s },
  ingredient: { fontSize: 19, color: colors.text },
  amount: { fontWeight: '700' },
  stepText: { fontSize: 26, lineHeight: 37, color: colors.text },
  footer: { flexDirection: 'row', gap: spacing.m, padding: spacing.l },
  footerButton: { flex: 1 },
}));
