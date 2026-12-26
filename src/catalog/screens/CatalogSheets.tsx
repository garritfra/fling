import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Ingredient, Label, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { normalizeName } from '../../lib/catalog';
import { labelsInDefaultOrder } from '../../lib/lists';
import { shareOf, type Share } from '../../lib/selection';
import { offerUndo } from '../../lib/undo';
import { Button, Chip, Input, Section } from '../../ui/components';
import { afterClosing, MenuPage, NamePage, Sheet, SheetFrame, SheetPage, type MenuAction } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { useLabelActions } from './actions';
import { changeIngredients, createLabel, useLabels, useLists } from '../api';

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
  /** Names of labels that are only created with "Apply". Until then, the normalized name is their id. */
  const [created, setCreated] = useState<readonly string[]>([]);

  const pantryShare = shareOf(ingredients, (i) => i.pantryStaple);
  const dirty = changed.size > 0 || pantry !== undefined;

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
    const sameName = (name: string) => normalizeName(name) === normalizeName(wanted);
    const existing = labels.data.find((label) => sameName(label.name));
    if (!existing && !created.some(sameName)) setCreated([...created, wanted]);
    const id = existing?.id ?? newLabelId(wanted);
    setChanged((current) => new Map(current).set(id, true));
  }

  function apply() {
    const ids = labels.data.map((label) => label.id).filter((id) => changed.has(id));
    const createdIds = created.filter((name) => changed.get(newLabelId(name))).map((name) => createLabel(householdId, name));
    const undo = changeIngredients(householdId, ingredients, {
      addLabels: [...ids.filter((id) => changed.get(id)), ...createdIds],
      removeLabels: ids.filter((id) => !changed.get(id)),
      pantryStaple: pantry,
    });
    onApplied();
    offerUndo(t('items.changed', { count: ingredients.length }), undo);
  }

  return (
    <Sheet
      title={t('items.editTitle', { count: ingredients.length })}
      unsaved={dirty}
      onClose={onClose}
      footer={<Button title={t('common.apply')} disabled={!dirty} onPress={apply} />}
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
          {created.map((name) => {
            const id = newLabelId(name);
            return <ShareChip key={id} label={name} share="none" value={changed.get(id)} onPress={() => tapLabel(id, 'none')} />;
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

const newLabelId = (name: string) => `new:${normalizeName(name)}`;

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

interface KeepProps<T> {
  title: string;
  hint: string;
  options: T[];
  onChoose: (kept: T) => void;
  onBack?: () => void;
  onClose: () => void;
}

/** Which one stays when several duplicates are merged. */
export function KeepSheet<T extends { id: string; name: string }>(props: KeepProps<T>) {
  return (
    <SheetFrame onBack={props.onBack} onClose={props.onClose}>
      <KeepPage {...props} />
    </SheetFrame>
  );
}

function KeepPage<T extends { id: string; name: string }>({ title, hint, options, onChoose, onBack, onClose }: KeepProps<T>) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <SheetPage title={title} onBack={onBack} onClose={onClose}>
      <Text style={styles.hint}>{hint}</Text>
      <View style={styles.rows}>
        {options.map((option) => (
          <Pressable key={option.id} style={styles.row} accessibilityRole="button" onPress={() => onChoose(option)}>
            <Text style={styles.rowText}>{option.name}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </SheetPage>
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
  const back = step === 'menu' ? undefined : () => setStep('menu');

  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {step === 'rename' ? (
        <NamePage
          title={t('labels.rename')}
          value={label.name}
          onSave={(name) => labelActions.rename(label, name)}
          onBack={back}
          onClose={onClose}
        />
      ) : step === 'merge' ? (
        <KeepPage
          title={t('labels.mergeInto', { name: label.name })}
          hint={t('labels.mergeHint', { name: label.name })}
          options={others}
          onChoose={(target) => {
            onClose();
            afterClosing(() => labelActions.merge(target, [label]));
          }}
          onBack={back}
          onClose={onClose}
        />
      ) : (
        <MenuPage
          title={label.name}
          onClose={onClose}
          actions={[
            { title: t('common.rename'), icon: 'pencil-outline', chevron: true, staysOpen: true, onPress: () => setStep('rename') },
            ...actions,
            {
              title: t('labels.merge'),
              icon: 'git-merge-outline',
              chevron: true,
              disabled: others.length === 0,
              staysOpen: true,
              onPress: () => setStep('merge'),
            },
            { title: t('common.delete'), icon: 'trash-outline', danger: true, onPress: () => labelActions.remove([label]) },
          ]}
        />
      )}
    </SheetFrame>
  );
}

const useStyles = createStyles((colors) => ({
  hint: { color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  rows: { gap: spacing.xs, marginTop: spacing.m },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, backgroundColor: colors.surface, borderRadius: 10, padding: spacing.m },
  rowText: { flex: 1, fontSize: 16, color: colors.text },
}));
