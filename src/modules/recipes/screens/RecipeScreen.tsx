import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Recipe, WithId } from '../../../../schema';
import { ArticleSheet } from '../../../catalog/ArticleSheet';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Centered, Section, Stepper } from '../../../ui/components';
import { confirm } from '../../../ui/confirm';
import { MenuSheet, MoreButton } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { deleteRecipes, useRecipes } from '../api';
import { formatDuration, parseDuration } from '../duration';
import { sourceHost } from '../importRecipe';
import { resolveIngredient } from '../resolve';
import { displayIngredient, scaleFactor } from '../scaling';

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
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  // Only the display is scaled, the base servings of the recipe stay unchanged.
  const [servings, setServings] = useState(recipe.ext.servings);
  const [openedArticle, setOpenedArticle] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const factor = scaleFactor(servings, recipe.ext.servings);
  const source = recipe.isBasedOn;
  // The source is the address of a recipe page or free text ("Cookbook, p. 84").
  const sourceIsLink = source !== undefined && /^https?:\/\//i.test(source);
  const minutes = parseDuration(recipe.totalTime);

  function edit() {
    router.push({ pathname: '/recipe-edit/[id]', params: { id: recipe.id } });
  }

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

  // Editing and deleting are in the header, no matter how long the recipe is.
  const headerOptions = useMemo(
    () => ({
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
          <MoreButton label={t('common.more', { name: recipe.name })} onPress={() => setMenuOpen(true)} />
        </View>
      ),
    }),
    [recipe.id, recipe.name, t, colors, styles],
  );

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={headerOptions} />
      <ScrollView contentContainerStyle={styles.content}>
        {recipe.image && <Image source={{ uri: recipe.image }} style={styles.image} />}
        <View style={styles.body}>
          <Text style={styles.title}>{recipe.name}</Text>
          {minutes !== undefined && <Text style={styles.meta}>{formatDuration(minutes)}</Text>}
          {source &&
            (sourceIsLink ? (
              <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(source)}>
                {sourceHost(source) ?? source}
              </Text>
            ) : (
              <Text style={styles.meta}>{source}</Text>
            ))}
          {recipe.description && <Text style={styles.description}>{recipe.description}</Text>}

          <View style={styles.servings}>
            <Text style={styles.servingsLabel}>{t('recipe.servings')}</Text>
            <Stepper value={servings} onChange={setServings} />
          </View>

          <Section title={t('recipe.ingredients')}>
            {recipe.ext.ingredients.map((entry, index) => {
              const { amount, name, note } = displayIngredient(entry, factor);
              return (
                <Pressable
                  key={index}
                  style={styles.ingredient}
                  accessibilityRole="button"
                  // If the item no longer exists, the name in the line counts.
                  onPress={() => setOpenedArticle(resolveIngredient(entry, ingredients.data)?.id ?? entry.ingredientId)}
                >
                  <Text style={styles.amount}>{amount}</Text>
                  <Text style={styles.ingredientName}>
                    {name}
                    {note && <Text style={styles.note}> {note}</Text>}
                  </Text>
                </Pressable>
              );
            })}
            {recipe.ext.ingredients.length > 0 && (
              <Text style={styles.muted}>{t('recipe.tapIngredient')}</Text>
            )}
          </Section>

          <Section title={t('recipe.steps')}>
            {recipe.recipeInstructions.map((step, index) => (
              <View key={index} style={styles.step}>
                <Text style={styles.stepNumber}>{index + 1}</Text>
                <Text style={styles.stepText}>{step.text}</Text>
              </View>
            ))}
          </Section>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={t('recipe.shop')}
          variant="secondary"
          style={styles.footerButton}
          disabled={recipe.ext.ingredients.length === 0}
          onPress={() => router.push({ pathname: '/recipe-shopping', params: { ids: recipe.id, servings: String(servings) } })}
        />
        <Button
          title={t('cook.title')}
          style={styles.footerButton}
          disabled={recipe.recipeInstructions.length === 0}
          onPress={() => router.push({ pathname: '/cook/[id]', params: { id: recipe.id, servings: String(servings) } })}
        />
      </View>

      {menuOpen && (
        <MenuSheet
          title={recipe.name}
          onClose={() => setMenuOpen(false)}
          actions={[
            { title: t('recipe.edit'), icon: 'pencil-outline', onPress: edit },
            { title: t('recipe.delete'), icon: 'trash-outline', danger: true, onPress: confirmDelete },
          ]}
        />
      )}
      {openedArticle && (
        <ArticleSheet householdId={householdId} ingredientId={openedArticle} onClose={() => setOpenedArticle(null)} />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  headerActions: { flexDirection: 'row' },
  headerIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: spacing.xl },
  image: { width: '100%', height: 220, backgroundColor: colors.border },
  body: { padding: spacing.l },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  meta: { color: colors.muted, marginTop: spacing.xs },
  link: { color: colors.primary, marginTop: spacing.xs },
  description: { color: colors.muted, marginTop: spacing.m, lineHeight: 20 },
  muted: { color: colors.muted },
  servings: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: spacing.xl,
  },
  servingsLabel: { fontSize: 17, fontWeight: '600', color: colors.text },
  ingredient: {
    flexDirection: 'row',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s + 2,
  },
  amount: { width: 76, textAlign: 'right', fontSize: 16, fontWeight: '600', color: colors.text },
  ingredientName: { flex: 1, fontSize: 16, color: colors.text },
  note: { color: colors.muted },
  step: { flexDirection: 'row', gap: spacing.m, marginBottom: spacing.m },
  stepNumber: { width: 24, fontSize: 17, fontWeight: '700', color: colors.primary },
  stepText: { flex: 1, fontSize: 17, lineHeight: 25, color: colors.text },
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
