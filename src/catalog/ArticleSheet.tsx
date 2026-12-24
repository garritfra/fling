import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import type { Ingredient, WithId } from '../../schema';
import { useInstant } from '../core/useInstant';
import { compareText, useI18n } from '../i18n';
import { normalizeName } from '../lib/catalog';
import { labelsInDefaultOrder } from '../lib/lists';
import { useRecipes } from '../modules/recipes/api';
import { recipesUsing } from '../modules/recipes/resolve';
import { Button, Chip, CommitInput, Input, Section } from '../ui/components';
import { ActionRows, Sheet, type MenuAction } from '../ui/sheets';
import { createStyles, spacing, useColors } from '../ui/theme';
import { useArticleActions } from './actions';
import {
  addAlias,
  createLabel,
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
 * `children` is what the sheet was opened for, e.g. the item's entries on the shopping list. It comes
 * first, followed by the item's labels and `actions`. The rest of the item, which the whole household
 * shares, is then a step away under "Item details".
 */
export function ArticleSheet({
  householdId,
  ingredientId,
  onClose,
  doneTitle,
  onDone,
  summary,
  actions = [],
  children,
}: {
  householdId: string;
  ingredientId: string;
  onClose: () => void;
  doneTitle?: string;
  /** Default: close. In a sorting run this moves on to the next item. */
  onDone?: () => void;
  /** With `children`: shown below the name, before the item's labels, e.g. the amount on the list. */
  summary?: string;
  /** With `children`: what can be done with them. */
  actions?: MenuAction[];
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  const labels = useLabels(householdId);
  const lists = useLists(householdId);
  const ingredient = ingredients.data.find((i) => i.id === ingredientId);
  /** The item's details as a step of their own. Without `children`, the sheet shows the whole item at once. */
  const [details, setDetails] = useState(false);

  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  /** Closes the sheet and goes to another page. */
  function leaveTo(navigate: () => void) {
    onClose();
    navigate();
  }

  if (!ingredient) {
    return (
      <Sheet title={t('item.title')} onClose={onClose} footer={<Button title={t('common.done')} onPress={onClose} />}>
        {ingredients.loaded && <Text style={styles.hint}>{t('item.gone')}</Text>}
      </Sheet>
    );
  }

  const done = <Button title={doneTitle ?? t('common.done')} onPress={onDone ?? onClose} />;
  const item = (labelSection?: ReactNode) => (
    <>
      <ArticleFields
        // Fresh state per item, e.g. when moving on in a sorting run.
        key={ingredient.id}
        householdId={householdId}
        ingredient={ingredient}
        labelSection={labelSection}
        onGone={onClose}
      />
      <ArticleManagement
        key={`manage:${ingredient.id}`}
        householdId={householdId}
        ingredient={ingredient}
        catalog={ingredients.data}
        onGone={onClose}
        onOpenRecipe={(id) => leaveTo(() => router.push({ pathname: '/recipe/[id]', params: { id } }))}
      />
    </>
  );

  if (!children) {
    return (
      <Sheet title={ingredient.name} onClose={onClose} footer={done}>
        {item(
          <ArticleLabels
            key={`labels:${ingredient.id}`}
            householdId={householdId}
            ingredient={ingredient}
            labels={orderedLabels}
            onManage={() => leaveTo(() => router.push('/labels'))}
          />,
        )}
      </Sheet>
    );
  }

  if (details) {
    // The labels stay on the first step, so that they are in one place only.
    return (
      <Sheet
        title={t('item.details')}
        subtitle={t('item.detailsFor', { name: ingredient.name })}
        onBack={() => setDetails(false)}
        onClose={onClose}
      >
        {item()}
      </Sheet>
    );
  }

  const labelNames = orderedLabels.filter((label) => ingredient.labelIds.includes(label.id)).map((label) => label.name);
  return (
    <Sheet
      title={ingredient.name}
      subtitle={[summary, labelNames.join(', ') || t('labels.none')].filter(Boolean).join(' · ')}
      onClose={onClose}
      footer={done}
    >
      {children}
      <ArticleLabels householdId={householdId} ingredient={ingredient} labels={orderedLabels} />
      <View style={styles.actions}>
        <ActionRows
          actions={[
            ...actions,
            {
              title: t('item.details'),
              detail: t('item.detailsHint'),
              icon: 'create-outline',
              chevron: true,
              onPress: () => setDetails(true),
            },
          ]}
        />
      </View>
    </Sheet>
  );
}

/** The item's labels as chips. The last chip creates a new label. */
function ArticleLabels({
  householdId,
  ingredient,
  labels,
  onManage,
}: {
  householdId: string;
  ingredient: WithId<Ingredient>;
  labels: { id: string; name: string }[];
  /** Leads to the page on which labels are renamed and deleted. */
  onManage?: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { id, labelIds } = ingredient;
  /** The text of the new label, `null` while none is being created. */
  const [newLabel, setNewLabel] = useState<string | null>(null);

  // Left without typing anything: the chip comes back. Android hides the keyboard without the field
  // losing focus, so leaving the field is not enough to notice.
  const untouched = newLabel !== null && !newLabel.trim();
  useEffect(() => {
    if (!untouched) return;
    const subscription = Keyboard.addListener('keyboardDidHide', () => setNewLabel(null));
    return () => subscription.remove();
  }, [untouched]);

  function addLabel() {
    const wanted = newLabel?.trim();
    setNewLabel(null);
    if (!wanted) return;
    // An existing label is selected instead of created twice.
    const existing = labels.find((label) => normalizeName(label.name) === normalizeName(wanted));
    setIngredientLabel(householdId, id, existing?.id ?? createLabel(householdId, wanted), true);
  }

  return (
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
        {newLabel === null && (
          <Chip label={`+ ${t('labels.new')}`} accessibilityLabel={t('labels.new')} onPress={() => setNewLabel('')} />
        )}
      </View>
      {newLabel !== null && (
        <Input
          value={newLabel}
          onChangeText={setNewLabel}
          autoFocus
          placeholder={t('labels.new')}
          accessibilityLabel={t('labels.new')}
          returnKeyType="done"
          onSubmitEditing={addLabel}
          onBlur={() => untouched && setNewLabel(null)}
        />
      )}
      {onManage && (
        <Text style={styles.link} onPress={onManage}>
          {t('item.editLabels')}
        </Text>
      )}
    </Section>
  );
}

function ArticleFields({
  householdId,
  ingredient,
  labelSection,
  onGone,
}: {
  householdId: string;
  ingredient: WithId<Ingredient>;
  /** Shown below the name, where the labels are part of this form. */
  labelSection?: ReactNode;
  /** The item was merged into another one. */
  onGone: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { id, name, pantryStaple, aliases } = ingredient;
  const actions = useArticleActions(householdId);
  const [newAlias, setNewAlias] = useState('');

  function addAliasFromInput() {
    if (normalizeName(newAlias) && normalizeName(newAlias) !== normalizeName(name)) addAlias(householdId, id, newAlias);
    setNewAlias('');
  }

  return (
    <>
      <Section title={t('item.title')}>
        <CommitInput
          value={name}
          onCommit={(text) => actions.rename(ingredient, text, onGone)}
          placeholder={t('common.name')}
        />
      </Section>

      {labelSection}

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
                hitSlop={{ top: 6, bottom: 6 }}
                accessibilityRole="button"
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
  const actions = useArticleActions(householdId);
  const recipes = useRecipes(householdId);
  const [filter, setFilter] = useState('');

  const { ready } = actions;
  const usedIn = useMemo(
    () => recipesUsing(recipes.data, ingredient.id).sort((a, b) => compareText(a.name, b.name, language)),
    [recipes.data, ingredient.id, language],
  );

  const candidates = useMemo(() => {
    const query = normalizeName(filter);
    if (!query || !ready) return [];
    return catalog
      .filter((other) => other.id !== ingredient.id && [other.nameNormalized, ...other.aliases].some((n) => n.includes(query)))
      .sort((a, b) => compareText(a.name, b.name, language))
      .slice(0, 6);
  }, [catalog, filter, ready, ingredient.id, language]);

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
            onPress={() => actions.merge(candidate, [ingredient], onGone)}
          >
            <Text style={styles.rowText}>{candidate.name}</Text>
          </Pressable>
        ))}
      </Section>

      <Button title={t('item.delete')} variant="danger" disabled={!ready} onPress={() => actions.remove([ingredient], onGone)} />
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  hint: { color: colors.muted },
  actions: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.s },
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
