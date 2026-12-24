import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Ingredient, Label, WithId } from '../../schema';
import { compareText, useI18n } from '../i18n';
import { findIngredient, normalizeName } from '../lib/catalog';
import { labelsInDefaultOrder } from '../lib/lists';
import { shareOf, type Share } from '../lib/selection';
import { offerUndo } from '../lib/undo';
import { Button, Chip, Input, Section } from '../ui/components';
import { afterClosing, MenuSheet, NameSheet, Sheet, type MenuAction } from '../ui/sheets';
import { createStyles, spacing, useColors } from '../ui/theme';
import { useLabelActions } from './actions';
import { changeIngredients, createIngredient, createLabel, useIngredients, useLabels, useLists } from './api';

/** Labels and pantry of several items at once. Nothing changes until "Apply": a wrong tap would affect many items. */
export function BulkEditSheet({
  householdId,
  ingredients,
  onClose,
  onApplied,
}: {
  householdId: string;
  ingredients: WithId<Ingredient>[];
  onClose: () => void;
  onApplied: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const labels = useLabels(householdId);
  const lists = useLists(householdId);
  const ordered = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);
  /** Only what was tapped. Everything else stays as it is on each item. */
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [pantry, setPantry] = useState<boolean | undefined>();
  const [newLabel, setNewLabel] = useState('');

  const pantryShare = shareOf(ingredients, (i) => i.pantryStaple);

  /** none/some → all → none → back to how it was. */
  function next(share: Share, value: boolean | undefined): boolean | undefined {
    if (share === 'some') return value === undefined ? true : value ? false : undefined;
    return value === undefined ? share === 'none' : undefined;
  }

  function tapLabel(id: string, share: Share) {
    setChanged((current) => {
      const result = new Map(current);
      const value = next(share, current.get(id));
      if (value === undefined) result.delete(id);
      else result.set(id, value);
      return result;
    });
  }

  function addLabel() {
    const wanted = newLabel.trim();
    setNewLabel('');
    if (!wanted) return;
    const existing = labels.data.find((label) => normalizeName(label.name) === normalizeName(wanted));
    const id = existing?.id ?? createLabel(householdId, wanted);
    setChanged((current) => new Map(current).set(id, true));
  }

  function apply() {
    const ids = [...changed.keys()];
    const undo = changeIngredients(householdId, ingredients, {
      addLabels: ids.filter((id) => changed.get(id)),
      removeLabels: ids.filter((id) => !changed.get(id)),
      pantryStaple: pantry,
    });
    onApplied();
    offerUndo(t('items.changed', { count: ingredients.length }), undo);
  }

  return (
    <Sheet
      title={t('items.editTitle', { count: ingredients.length })}
      onClose={onClose}
      footer={<Button title={t('common.apply')} disabled={changed.size === 0 && pantry === undefined} onPress={apply} />}
    >
      <Section title={t('nav.labels')}>
        <Text style={styles.hint}>{t('items.editHint')}</Text>
        <View style={styles.chips}>
          {ordered.map((label) => {
            const share = shareOf(ingredients, (i) => i.labelIds.includes(label.id));
            return (
              <ShareChip key={label.id} label={label.name} share={share} value={changed.get(label.id)} onPress={() => tapLabel(label.id, share)} />
            );
          })}
        </View>
        <Input
          value={newLabel}
          onChangeText={setNewLabel}
          placeholder={t('labels.new')}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={addLabel}
        />
      </Section>
      <Section title={t('items.pantry')}>
        <View style={styles.chips}>
          <ShareChip label={t('item.alwaysHave')} share={pantryShare} value={pantry} onPress={() => setPantry(next(pantryShare, pantry))} />
        </View>
      </Section>
    </Sheet>
  );
}

/** A chip for several items: selected on all, on some ("–") or on none of them. */
function ShareChip({
  label,
  share,
  value,
  onPress,
}: {
  label: string;
  share: Share;
  /** What was tapped, `undefined` if untouched. */
  value: boolean | undefined;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const shown: Share = value === undefined ? share : value ? 'all' : 'none';
  return (
    <Chip
      label={shown === 'some' ? `– ${label}` : label}
      selected={shown === 'all'}
      checked={shown === 'some' ? 'mixed' : shown === 'all'}
      accessibilityLabel={shown === 'some' ? t('items.onSome', { name: label }) : label}
      onPress={onPress}
    />
  );
}

/** Search for an item, or create it. */
export function ChooseItemSheet({
  householdId,
  title,
  hint,
  exclude,
  onChoose,
  onClose,
}: {
  householdId: string;
  title: string;
  hint: string;
  exclude: string;
  onChoose: (ingredient: { id: string; name: string }) => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  const [text, setText] = useState('');
  const query = normalizeName(text);
  const match = findIngredient(text, ingredients.data);
  const found = query
    ? ingredients.data
        .filter((i) => i.id !== exclude && (i.id === match?.id || [i.nameNormalized, ...i.aliases].some((n) => n.includes(query))))
        .sort((a, b) => compareText(a.name, b.name, language))
        .slice(0, 8)
    : [];
  return (
    <Sheet title={title} onClose={onClose}>
      <Text style={styles.hint}>{hint}</Text>
      <View style={styles.rows}>
        <Input value={text} onChangeText={setText} autoFocus placeholder={t('item.search')} accessibilityLabel={t('item.search')} />
        {found.map((ingredient) => (
          <Pressable key={ingredient.id} style={styles.row} accessibilityRole="button" onPress={() => onChoose(ingredient)}>
            <Text style={styles.rowText}>{ingredient.name}</Text>
          </Pressable>
        ))}
        {query !== '' && !match && ingredients.loaded && (
          <Pressable
            style={styles.row}
            accessibilityRole="button"
            onPress={() => onChoose({ id: createIngredient(householdId, text), name: text.trim() })}
          >
            <Text style={[styles.rowText, styles.create]}>{t('items.create', { name: text.trim() })}</Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}

/** Which one stays when several duplicates are merged. */
export function KeepSheet<T extends { id: string; name: string }>({
  title,
  hint,
  options,
  onChoose,
  onClose,
}: {
  title: string;
  hint: string;
  options: T[];
  onChoose: (kept: T) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Sheet title={title} onClose={onClose}>
      <Text style={styles.hint}>{hint}</Text>
      <View style={styles.rows}>
        {options.map((option) => (
          <Pressable key={option.id} style={styles.row} accessibilityRole="button" onPress={() => onChoose(option)}>
            <Text style={styles.rowText}>{option.name}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/** Rename, merge and delete a label, wherever it is shown. `actions`: what else can be done with it there. */
export function LabelMenu({
  householdId,
  label,
  actions = [],
  onClose,
}: {
  householdId: string;
  label: WithId<Label>;
  actions?: MenuAction[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const labels = useLabels(householdId);
  const labelActions = useLabelActions(householdId);
  const [step, setStep] = useState<'menu' | 'rename' | 'merge'>('menu');
  const others = labels.data.filter((other) => other.id !== label.id);

  if (step === 'rename') {
    return (
      <NameSheet
        title={t('labels.rename')}
        value={label.name}
        onSave={(name) => labelActions.rename(label, name)}
        onClose={onClose}
      />
    );
  }
  if (step === 'merge') {
    return (
      <KeepSheet
        title={t('labels.mergeInto', { name: label.name })}
        hint={t('labels.mergeHint', { name: label.name })}
        options={others}
        onChoose={(target) => {
          onClose();
          afterClosing(() => labelActions.merge(target, [label]));
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <MenuSheet
      title={label.name}
      onClose={onClose}
      actions={[
        { title: t('common.rename'), icon: 'pencil-outline', staysOpen: true, onPress: () => setStep('rename') },
        ...actions,
        { title: t('labels.merge'), icon: 'git-merge-outline', disabled: others.length === 0, staysOpen: true, onPress: () => setStep('merge') },
        { title: t('common.delete'), icon: 'trash-outline', danger: true, onPress: () => labelActions.remove([label]) },
      ]}
    />
  );
}

const useStyles = createStyles((colors) => ({
  hint: { color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  rows: { gap: spacing.xs, marginTop: spacing.m },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, backgroundColor: colors.surface, borderRadius: 10, padding: spacing.m },
  rowText: { flex: 1, fontSize: 16, color: colors.text },
  create: { color: colors.primary },
}));
