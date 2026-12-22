import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Ingredient, WithId } from '../../schema';
import { normalizeName } from '../lib/catalog';
import { labelsInDefaultOrder } from '../lib/lists';
import { reassignRecipeIngredient, useRecipes } from '../modules/recipes/api';
import { recipesUsing } from '../modules/recipes/resolve';
import { deleteShoppingItems, reassignIngredient, useShoppingItems } from '../modules/shopping/api';
import { Button, Chip, Input, KeyboardAvoid, Section } from '../ui/components';
import { colors, spacing } from '../ui/theme';
import {
  addAlias,
  createLabel,
  deleteIngredient,
  mergeIngredientInto,
  removeAlias,
  setIngredientLabel,
  updateIngredient,
  useIngredients,
  useLabels,
  useLists,
} from './api';

/**
 * Das Artikel-Blatt: alles zu einem Artikel an einer Stelle – Name, Labels, Vorrat, Aliase, wo er
 * verwendet wird, Zusammenführen und Löschen. Überall dasselbe: Einkaufsliste, Artikel-Tab und
 * Rezept öffnen es. Änderungen gelten sofort, es gibt kein Speichern.
 *
 * `children` erscheinen unter den Stammdaten (z. B. die Einträge des Artikels auf der Einkaufsliste).
 */
export function ArticleSheet({
  householdId,
  ingredientId,
  onClose,
  doneTitle = 'Fertig',
  onDone,
  children,
}: {
  householdId: string;
  ingredientId: string;
  onClose: () => void;
  doneTitle?: string;
  /** Standard: schließen. Im Durchlauf „Einsortieren“ geht es hier zum nächsten Artikel. */
  onDone?: () => void;
  children?: ReactNode;
}) {
  const ingredients = useIngredients(householdId);
  const labels = useLabels(householdId);
  const lists = useLists(householdId);
  const ingredient = ingredients.data.find((i) => i.id === ingredientId);
  const insets = useSafeAreaInsets();

  // Labels in der Reihenfolge der Liste „Alle“.
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  /** Das Blatt schließen und zu einer anderen Seite gehen. */
  function leaveTo(navigate: () => void) {
    onClose();
    navigate();
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoid style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {ingredient ? (
              <>
                <ArticleFields
                  // Pro Artikel frischer Zustand, z. B. beim Weiterschalten im Durchlauf.
                  key={ingredient.id}
                  householdId={householdId}
                  ingredient={ingredient}
                  labels={orderedLabels}
                  onManageLabels={() => leaveTo(() => router.push('/labels'))}
                />
                {children}
                <ArticleManagement
                  key={`manage:${ingredient.id}`}
                  householdId={householdId}
                  ingredient={ingredient}
                  catalog={ingredients.data}
                  onGone={onClose}
                  onOpenRecipe={(id) => leaveTo(() => router.push({ pathname: '/recipe/[id]', params: { id } }))}
                />
              </>
            ) : (
              ingredients.loaded && <Text style={styles.hint}>Diesen Artikel gibt es nicht mehr.</Text>
            )}
          </ScrollView>
          {/* Der Knopf bleibt stehen, egal wie lang das Blatt ist – und liegt nicht unter der Systemleiste. */}
          <View style={[styles.footer, { paddingBottom: spacing.l + insets.bottom }]}>
            <Button title={doneTitle} onPress={onDone ?? onClose} />
          </View>
        </View>
      </KeyboardAvoid>
    </Modal>
  );
}

function ArticleFields({
  householdId,
  ingredient,
  labels,
  onManageLabels,
}: {
  householdId: string;
  ingredient: WithId<Ingredient>;
  labels: { id: string; name: string }[];
  onManageLabels: () => void;
}) {
  const { id, name, labelIds, pantryStaple, aliases } = ingredient;
  const [nameText, setNameText] = useState(name);
  const [newLabel, setNewLabel] = useState('');
  const [newAlias, setNewAlias] = useState('');

  function commitName() {
    const trimmed = nameText.trim();
    if (trimmed && trimmed !== name) updateIngredient(householdId, id, { name: trimmed });
    else setNameText(name);
  }

  function addLabel() {
    const wanted = newLabel.trim();
    if (!wanted) return;
    // Gibt es das Label schon, wird es gewählt statt doppelt angelegt.
    const existing = labels.find((label) => normalizeName(label.name) === normalizeName(wanted));
    setIngredientLabel(householdId, id, existing?.id ?? createLabel(householdId, wanted), true);
    setNewLabel('');
  }

  function addAliasFromInput() {
    if (normalizeName(newAlias) && normalizeName(newAlias) !== normalizeName(name)) addAlias(householdId, id, newAlias);
    setNewAlias('');
  }

  return (
    <>
      <Section title="Artikel">
        <Input value={nameText} onChangeText={setNameText} onEndEditing={commitName} placeholder="Name" />
      </Section>

      <Section title="Labels">
        <View style={styles.chips}>
          {labels.map((label) => {
            const selected = labelIds.includes(label.id);
            return (
              <Chip
                key={label.id}
                label={label.name}
                selected={selected}
                onPress={() => setIngredientLabel(householdId, id, label.id, !selected)}
              />
            );
          })}
        </View>
        <Input
          value={newLabel}
          onChangeText={setNewLabel}
          placeholder="Neues Label"
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={addLabel}
        />
        <Text style={styles.link} onPress={onManageLabels}>
          Labels umbenennen oder löschen
        </Text>
      </Section>

      <Section title="Vorrat">
        <View style={styles.chips}>
          <Chip
            label="Haben wir immer da"
            selected={pantryStaple}
            onPress={() => updateIngredient(householdId, id, { pantryStaple: !pantryStaple })}
          />
        </View>
        <Text style={styles.hint}>Vorrat ist abgewählt, wenn ein Rezept auf die Einkaufsliste kommt.</Text>
      </Section>

      <Section title="Auch bekannt als">
        <Text style={styles.hint}>Unter diesen Namen wird der Artikel in Rezepten und auf der Liste erkannt.</Text>
        {aliases.length > 0 && (
          <View style={styles.chips}>
            {aliases.map((alias) => (
              <Pressable
                key={alias}
                style={styles.alias}
                accessibilityLabel={`Alias ${alias} entfernen`}
                onPress={() => removeAlias(householdId, id, alias)}
              >
                <Text style={styles.aliasText}>{alias}</Text>
                <Ionicons name="close" size={14} color={colors.muted} />
              </Pressable>
            ))}
          </View>
        )}
        <Input
          value={newAlias}
          onChangeText={setNewAlias}
          placeholder="Weiterer Name"
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={addAliasFromInput}
        />
      </Section>
    </>
  );
}

/** Wo der Artikel verwendet wird, Zusammenführen mit einem anderen, Löschen. */
function ArticleManagement({
  householdId,
  ingredient,
  catalog,
  onGone,
  onOpenRecipe,
}: {
  householdId: string;
  ingredient: WithId<Ingredient>;
  catalog: WithId<Ingredient>[];
  /** Der Artikel wurde zusammengeführt oder gelöscht. */
  onGone: () => void;
  onOpenRecipe: (recipeId: string) => void;
}) {
  const items = useShoppingItems(householdId);
  const recipes = useRecipes(householdId);
  const [filter, setFilter] = useState('');

  // Ohne vollständige Einkaufsliste und Rezepte blieben beim Umhängen und Löschen Verweise zurück.
  const ready = items.loaded && recipes.loaded;
  const usedIn = useMemo(
    () => recipesUsing(recipes.data, ingredient.id).sort((a, b) => a.name.localeCompare(b.name, 'de')),
    [recipes.data, ingredient.id],
  );
  const ownItems = items.data.filter((item) => item.ingredientId === ingredient.id);

  const candidates = useMemo(() => {
    const query = normalizeName(filter);
    if (!query || !ready) return [];
    return catalog
      .filter((other) => other.id !== ingredient.id && [other.nameNormalized, ...other.aliases].some((n) => n.includes(query)))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .slice(0, 6);
  }, [catalog, filter, ready, ingredient.id]);

  function mergeInto(target: WithId<Ingredient>) {
    // Erst die Verweise der Module umhängen (über deren Schnittstellen), dann zusammenführen.
    reassignIngredient(householdId, items.data, ingredient.id, target.id);
    reassignRecipeIngredient(householdId, recipes.data, ingredient.id, target.id);
    mergeIngredientInto(householdId, target, ingredient);
    onGone();
  }

  function confirmDelete() {
    const consequences = [
      ownItems.length === 1
        ? '1 Eintrag auf der Einkaufsliste wird entfernt.'
        : ownItems.length > 1
          ? `${ownItems.length} Einträge auf der Einkaufsliste werden entfernt.`
          : '',
      usedIn.length > 0
        ? `${usedIn.length === 1 ? '1 Rezept verwendet' : `${usedIn.length} Rezepte verwenden`} den Artikel. Die Zutatenzeilen dort bleiben stehen; kommt so ein Rezept auf die Einkaufsliste, entsteht der Artikel neu.`
        : '',
    ].filter(Boolean);
    Alert.alert(`„${ingredient.name}“ löschen?`, consequences.join('\n\n') || 'Der Artikel wird nirgends verwendet.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: () => {
          deleteShoppingItems(householdId, ownItems);
          deleteIngredient(householdId, ingredient.id);
          onGone();
        },
      },
    ]);
  }

  return (
    <>
      {usedIn.length > 0 && (
        <Section title="In Rezepten">
          {usedIn.map((recipe) => (
            <Pressable key={recipe.id} style={styles.row} onPress={() => onOpenRecipe(recipe.id)}>
              <Text style={styles.rowText}>{recipe.name}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </Section>
      )}

      <Section title="Zusammenführen mit …">
        <Text style={styles.hint}>
          Für doppelte Artikel: „{ingredient.name}“ wird zum Alias des gewählten Artikels. Einträge auf der
          Einkaufsliste und in Rezepten wandern mit. Ein Tipp führt sofort zusammen.
        </Text>
        <Input value={filter} onChangeText={setFilter} placeholder="Artikel suchen" />
        {candidates.map((candidate) => (
          <Pressable
            key={candidate.id}
            style={styles.row}
            accessibilityLabel={`Mit ${candidate.name} zusammenführen`}
            onPress={() => mergeInto(candidate)}
          >
            <Text style={styles.rowText}>{candidate.name}</Text>
          </Pressable>
        ))}
      </Section>

      <Button title="Artikel löschen" variant="danger" disabled={!ready} onPress={confirmDelete} />
    </>
  );
}

/**
 * Durchlauf „Einsortieren“: zeigt die übergebenen Artikel nacheinander im Artikel-Blatt.
 * Die Reihenfolge steht beim Start fest – einsortierte Artikel fallen sonst mitten im Durchlauf weg.
 */
export function ArticleSortingRun({
  householdId,
  ingredientIds,
  onClose,
}: {
  householdId: string;
  ingredientIds: string[];
  onClose: () => void;
}) {
  const [queue] = useState(ingredientIds);
  const [index, setIndex] = useState(0);
  const remaining = queue.length - index - 1;

  if (queue.length === 0) return null;
  return (
    <ArticleSheet
      householdId={householdId}
      ingredientId={queue[index]}
      onClose={onClose}
      doneTitle={remaining > 0 ? `Weiter (noch ${remaining})` : 'Fertig'}
      onDone={() => (remaining > 0 ? setIndex(index + 1) : onClose())}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: { maxHeight: '90%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  scroll: { flexShrink: 1 },
  content: { padding: spacing.xl, paddingBottom: spacing.l },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  hint: { color: colors.muted },
  link: { color: colors.primary, fontWeight: '600', paddingVertical: spacing.xs },
  alias: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  aliasText: { color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.m,
  },
  rowText: { flex: 1, fontSize: 16, color: colors.text },
});
