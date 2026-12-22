import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, ToastAndroid, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, WithId } from '../../../../schema';
import { createIngredient, useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { normalizeName } from '../../../lib/catalog';
import { formatAmount } from '../../../lib/units';
import { Button, Centered, Stepper } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { addShoppingItems, useShoppingItems } from '../../shopping/api';
import { useRecipes } from '../api';
import { alreadyOnList, shoppingCandidates, type ShoppingCandidate } from '../shopping';

/**
 * Prüfschritt vor der Einkaufsliste: Zutaten der gewählten Rezepte mit Häkchen. Abwählen, was noch
 * da ist. Vorrat ist von vornherein abgewählt. Was schon offen auf der Liste steht, bekommt einen
 * Vermerk – angehakt bleibt es trotzdem.
 */
export function RecipeShoppingScreen() {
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
  const onList = useMemo(() => alreadyOnList(shoppingItems.data), [shoppingItems.data]);

  if (!recipes.loaded || !ingredients.loaded) return null;
  if (selected.length === 0) {
    return (
      <Centered>
        <Text style={styles.muted}>Keine Rezepte ausgewählt.</Text>
        <Button title="Zurück" variant="secondary" onPress={() => router.back()} />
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
  /** Vermerk je Artikel, der schon offen auf der Einkaufsliste steht. */
  onList: Map<string, string>;
  /** Nur bei einem einzelnen Rezept: die in der Rezeptansicht gewählten Portionen. */
  initialServings?: number;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [servings, setServings] = useState<Record<string, number>>({});
  /** Abweichungen von der Vorbelegung (alles außer Vorrat ist angehakt). */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  /** Stand der Vermerke beim Hinzufügen – die eigenen neuen Einträge zählten sonst sofort als „schon auf der Liste“. */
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
    // Artikel, die es nicht mehr gibt (gelöscht), entstehen hier neu – je Name einmal.
    const created = new Map<string, string>();
    const idFor = (candidate: ShoppingCandidate) => {
      if (candidate.ingredientId) return candidate.ingredientId;
      const key = normalizeName(candidate.name);
      const id = created.get(key) ?? createIngredient(householdId, candidate.name);
      created.set(key, id);
      return id;
    };
    // Ein Eintrag pro Zutat und Rezept – zusammengefasst wird erst in der Anzeige der Einkaufsliste.
    for (const { recipe, candidates } of groups) {
      const items = candidates
        .filter((candidate) => isChecked(recipe, candidate))
        .map((candidate) => ({ ingredientId: idFor(candidate), amount: candidate.amount, unit: candidate.unit }));
      if (items.length > 0) addShoppingItems(householdId, items, { type: 'recipe', recipeId: recipe.id }, personId);
    }
    if (Platform.OS === 'android') {
      ToastAndroid.show(count === 1 ? '1 Zutat auf der Einkaufsliste' : `${count} Zutaten auf der Einkaufsliste`, ToastAndroid.SHORT);
    }
    router.back();
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.muted}>Wähle ab, was ihr noch da habt. Vorrat ist schon abgewählt.</Text>
        {groups.map(({ recipe, candidates }) => (
          <View key={recipe.id} style={styles.group}>
            <View style={styles.groupHeader}>
              <View style={styles.groupTitle}>
                <Text style={styles.recipeName}>{recipe.name}</Text>
                <Text style={styles.muted}>Portionen</Text>
              </View>
              <Stepper value={servingsOf(recipe)} onChange={(value) => setServings({ ...servings, [recipe.id]: value })} />
            </View>
            {candidates.length === 0 && <Text style={styles.muted}>Dieses Rezept hat keine Zutaten.</Text>}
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
                  {candidate.pantryStaple && <Text style={styles.tag}>Vorrat</Text>}
                  {candidate.amount !== undefined && candidate.unit && (
                    <Text style={styles.amount}>{formatAmount(candidate.amount, candidate.unit)}</Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={count === 1 ? '1 Zutat auf die Einkaufsliste' : `${count} Zutaten auf die Einkaufsliste`}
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
