import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Ingredient, WithId } from '../../schema';
import { useInstant } from '../core/useInstant';
import { compareText, useI18n } from '../i18n';
import { normalizeName } from '../lib/catalog';
import { labelsInDefaultOrder } from '../lib/lists';
import { reassignRecipeIngredient, useRecipes } from '../modules/recipes/api';
import { recipesUsing } from '../modules/recipes/resolve';
import { deleteShoppingItems, reassignIngredient, useShoppingItems } from '../modules/shopping/api';
import { Button, Chip, CommitInput, Input, KeyboardAvoid, Section } from '../ui/components';
import { createStyles, spacing, useColors } from '../ui/theme';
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
 * The item sheet: everything about an item in one place: name, labels, pantry, aliases, where it is
 * used, merging and deleting. The shopping list, items tab and recipes all open the same sheet.
 * Changes apply immediately, there is no save button.
 *
 * `children` appear below the main fields (e.g. the item's entries on the shopping list).
 */
export function ArticleSheet({
  householdId,
  ingredientId,
  onClose,
  doneTitle,
  onDone,
  children,
}: {
  householdId: string;
  ingredientId: string;
  onClose: () => void;
  doneTitle?: string;
  /** Default: close. In a sorting run this moves on to the next item. */
  onDone?: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  const labels = useLabels(householdId);
  const lists = useLists(householdId);
  const ingredient = ingredients.data.find((i) => i.id === ingredientId);
  const insets = useSafeAreaInsets();

  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  /** Closes the sheet and goes to another page. */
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
                  // Fresh state per item, e.g. when moving on in a sorting run.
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
              ingredients.loaded && <Text style={styles.hint}>{t('item.gone')}</Text>
            )}
          </ScrollView>
          {/* The button stays in place however long the sheet is, and is not covered by the system bar. */}
          <View style={[styles.footer, { paddingBottom: spacing.l + insets.bottom }]}>
            <Button title={doneTitle ?? t('common.done')} onPress={onDone ?? onClose} />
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
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { id, name, labelIds, pantryStaple, aliases } = ingredient;
  const [newLabel, setNewLabel] = useState('');
  const [newAlias, setNewAlias] = useState('');

  function addLabel() {
    const wanted = newLabel.trim();
    if (!wanted) return;
    // An existing label is selected instead of created twice.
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
      <Section title={t('item.title')}>
        <CommitInput
          value={name}
          onCommit={(text) => updateIngredient(householdId, id, { name: text })}
          placeholder={t('common.name')}
        />
      </Section>

      <Section title={t('nav.labels')}>
        <View style={styles.chips}>
          {labels.map((label) => (
            <ToggleChip
              key={label.id}
              label={label.name}
              selected={labelIds.includes(label.id)}
              onChange={(selected) => setIngredientLabel(householdId, id, label.id, selected)}
            />
          ))}
        </View>
        <Input
          value={newLabel}
          onChangeText={setNewLabel}
          placeholder={t('labels.new')}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={addLabel}
        />
        <Text style={styles.link} onPress={onManageLabels}>
          {t('item.editLabels')}
        </Text>
      </Section>

      <Section title={t('items.pantry')}>
        <View style={styles.chips}>
          <ToggleChip
            label={t('item.alwaysHave')}
            selected={pantryStaple}
            onChange={(selected) => updateIngredient(householdId, id, { pantryStaple: selected })}
          />
        </View>
        <Text style={styles.hint}>{t('item.pantryHint')}</Text>
      </Section>

      <Section title={t('item.aliases')}>
        <Text style={styles.hint}>{t('item.aliasesHint')}</Text>
        {aliases.length > 0 && (
          <View style={styles.chips}>
            {aliases.map((alias) => (
              <Pressable
                key={alias}
                style={styles.alias}
                accessibilityLabel={t('item.removeAlias', { name: alias })}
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
          placeholder={t('item.newAlias')}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={addAliasFromInput}
        />
      </Section>
    </>
  );
}

/** A chip for a stored value. It reacts to the tap itself, not only once the value is stored. */
function ToggleChip({
  label,
  selected,
  onChange,
}: {
  label: string;
  selected: boolean;
  onChange: (selected: boolean) => void;
}) {
  const [shown, setShown] = useInstant(selected);
  return (
    <Chip
      label={label}
      selected={shown}
      onPress={() => {
        setShown(!shown);
        onChange(!shown);
      }}
    />
  );
}

/** Where the item is used, merging it with another one, deleting it. */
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
  /** The item was merged or deleted. */
  onGone: () => void;
  onOpenRecipe: (recipeId: string) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const items = useShoppingItems(householdId);
  const recipes = useRecipes(householdId);
  const [filter, setFilter] = useState('');

  // Without the complete shopping list and recipes, moving or deleting would leave references behind.
  const ready = items.loaded && recipes.loaded;
  const usedIn = useMemo(
    () => recipesUsing(recipes.data, ingredient.id).sort((a, b) => compareText(a.name, b.name, language)),
    [recipes.data, ingredient.id, language],
  );
  const ownItems = items.data.filter((item) => item.ingredientId === ingredient.id);

  const candidates = useMemo(() => {
    const query = normalizeName(filter);
    if (!query || !ready) return [];
    return catalog
      .filter((other) => other.id !== ingredient.id && [other.nameNormalized, ...other.aliases].some((n) => n.includes(query)))
      .sort((a, b) => compareText(a.name, b.name, language))
      .slice(0, 6);
  }, [catalog, filter, ready, ingredient.id, language]);

  function mergeInto(target: WithId<Ingredient>) {
    // First move the modules' references (through their interfaces), then merge.
    reassignIngredient(householdId, items.data, ingredient.id, target.id);
    reassignRecipeIngredient(householdId, recipes.data, ingredient.id, target.id);
    mergeIngredientInto(householdId, target, ingredient);
    onGone();
  }

  function confirmDelete() {
    const consequences = [
      ownItems.length > 0 ? t('item.entriesRemoved', { count: ownItems.length }) : '',
      usedIn.length > 0 ? t('item.usedInRecipes', { count: usedIn.length }) : '',
    ].filter(Boolean);
    Alert.alert(t('common.deleteTitle', { name: ingredient.name }), consequences.join('\n\n') || t('item.unused'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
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
        <Section title={t('item.inRecipes')}>
          {usedIn.map((recipe) => (
            <Pressable key={recipe.id} style={styles.row} onPress={() => onOpenRecipe(recipe.id)}>
              <Text style={styles.rowText}>{recipe.name}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </Section>
      )}

      <Section title={t('item.merge')}>
        <Text style={styles.hint}>
          {t('item.mergeHint', { name: ingredient.name })}
        </Text>
        <Input value={filter} onChangeText={setFilter} placeholder={t('item.search')} />
        {candidates.map((candidate) => (
          <Pressable
            key={candidate.id}
            style={styles.row}
            accessibilityLabel={t('item.mergeWith', { name: candidate.name })}
            onPress={() => mergeInto(candidate)}
          >
            <Text style={styles.rowText}>{candidate.name}</Text>
          </Pressable>
        ))}
      </Section>

      <Button title={t('item.delete')} variant="danger" disabled={!ready} onPress={confirmDelete} />
    </>
  );
}

/**
 * Sorting run: shows the given items one after another in the item sheet.
 * The order is fixed at the start, otherwise sorted items would drop out in the middle of the run.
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
  const { t } = useI18n();
  const [queue] = useState(ingredientIds);
  const [index, setIndex] = useState(0);
  const remaining = queue.length - index - 1;

  if (queue.length === 0) return null;
  return (
    <ArticleSheet
      householdId={householdId}
      ingredientId={queue[index]}
      onClose={onClose}
      doneTitle={remaining > 0 ? t('item.next', { count: remaining }) : t('common.done')}
      onDone={() => (remaining > 0 ? setIndex(index + 1) : onClose())}
    />
  );
}

const useStyles = createStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: { maxHeight: '90%', backgroundColor: colors.sheet, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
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
}));
