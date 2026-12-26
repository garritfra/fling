import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Ingredient, Label, WithId } from '../../schema';
import { useInstant } from '../core/useInstant';
import { useI18n } from '../i18n';
import { normalizeName, suggestIngredients } from '../lib/catalog';
import { isOther } from '../lib/lists';
import { toggled } from '../lib/selection';
import { offerUndo } from '../lib/undo';
import { useRecipes } from '../modules/recipes/api';
import { recipesUsing } from '../modules/recipes/resolve';
import { Button, Card, Input, Row, Section } from '../ui/components';
import { SelectionMark } from '../ui/selection';
import { SheetPage } from '../ui/sheets';
import { createStyles, spacing, useColors } from '../ui/theme';
import { addAlias, createIngredient, removeAlias, setFitsNoLabel, setIngredientLabel, useIngredients } from './api';
import { NewLabelInput } from './NewLabelInput';
import { resemblingItems, searchItems } from './search';

/** The steps of the item sheet (`ArticleSheet`). What they have in common: */
interface StepProps {
  onBack: () => void;
  onClose: () => void;
  docked: boolean;
}

/** The labels of an item, of which it can have several. */
export function LabelsPage({
  householdId,
  ingredient,
  labels,
  onManage,
  ...page
}: StepProps & {
  householdId: string;
  ingredient: WithId<Ingredient>;
  labels: WithId<Label>[];
  /** Leads to the page on which labels are renamed and deleted. */
  onManage: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [creating, setCreating] = useState(false);
  const stopCreating = useCallback(() => setCreating(false), []);
  const change = (labelId: string, selected: boolean) => setIngredientLabel(householdId, ingredient.id, labelId, selected);
  return (
    <SheetPage {...page} title={t('nav.labels')} subtitle={ingredient.name}>
      <View style={styles.groups}>
        <Card>
          {labels.map((label) => (
            <CheckRow
              key={label.id}
              title={label.name}
              checked={ingredient.labelIds.includes(label.id)}
              onChange={(checked) => change(label.id, checked)}
            />
          ))}
          <CheckRow
            title={t('labels.other')}
            checked={isOther(ingredient, labels)}
            onChange={(checked) => setFitsNoLabel(householdId, ingredient, checked)}
          />
          {!creating && <Row title={t('labels.new')} icon="add" tone="accent" onPress={() => setCreating(true)} />}
        </Card>
        {creating && (
          <NewLabelInput
            householdId={householdId}
            labels={labels}
            onLabel={(labelId) => change(labelId, true)}
            onClose={stopCreating}
          />
        )}
        <Card>
          <Row title={t('item.editLabels')} chevron onPress={onManage} />
        </Card>
      </View>
    </SheetPage>
  );
}

/** Reacts to the tap itself, not only once the value is stored. */
function CheckRow({ title, checked, onChange }: { title: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const [shown, setShown] = useInstant(checked);
  return (
    <Row
      title={title}
      leading={<SelectionMark selected={shown} />}
      accessibilityRole="checkbox"
      checked={shown}
      onPress={() => {
        setShown(!shown);
        onChange(!shown);
      }}
    />
  );
}

/** Other names by which the item is recognized. */
export function AliasesPage({
  householdId,
  ingredient,
  ...page
}: StepProps & { householdId: string; ingredient: WithId<Ingredient> }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { id, name, aliases } = ingredient;
  const [text, setText] = useState('');

  function add() {
    if (normalizeName(text) && normalizeName(text) !== normalizeName(name)) addAlias(householdId, id, text);
    setText('');
  }

  function remove(alias: string) {
    removeAlias(householdId, id, alias);
    offerUndo(t('undo.removed', { name: alias }), () => addAlias(householdId, id, alias));
  }

  return (
    <SheetPage {...page} title={t('item.aliases')} subtitle={name}>
      <View style={styles.groups}>
        <Text style={styles.hint}>{t('item.aliasesHint')}</Text>
        {aliases.length > 0 && (
          <Card>
            {aliases.map((alias) => (
              <Row
                key={alias}
                title={alias}
                trailing={
                  <Pressable
                    style={styles.remove}
                    accessibilityRole="button"
                    accessibilityLabel={t('item.removeAlias', { name: alias })}
                    onPress={() => remove(alias)}
                  >
                    <Ionicons name="close" size={20} color={colors.muted} />
                  </Pressable>
                }
              />
            ))}
          </Card>
        )}
        <View style={styles.add}>
          <Input
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={t('item.newAlias')}
            accessibilityLabel={t('item.newAlias')}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={add}
          />
          <Button title={t('common.add')} variant="secondary" disabled={!text.trim()} onPress={add} />
        </View>
      </View>
    </SheetPage>
  );
}

export function RenamePage({ name, onSave, ...page }: StepProps & { name: string; onSave: (name: string) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const [text, setText] = useState(name);
  const wanted = text.trim();
  const save = () => {
    if (wanted) onSave(wanted);
  };
  return (
    <SheetPage
      {...page}
      title={t('item.rename')}
      footer={<Button title={t('common.save')} disabled={!wanted} onPress={save} />}
    >
      <View style={styles.groups}>
        <Input
          value={text}
          onChangeText={setText}
          autoFocus
          selectTextOnFocus
          placeholder={t('common.name')}
          accessibilityLabel={t('common.name')}
          returnKeyType="done"
          onSubmitEditing={save}
        />
        <Text style={styles.hint}>{t('item.renameHint')}</Text>
      </View>
    </SheetPage>
  );
}

/** Duplicates of an item: the item itself stays, the chosen ones become aliases of it. */
export function MergePage({
  householdId,
  ingredient,
  labels,
  ready,
  onMerge,
  ...page
}: StepProps & {
  householdId: string;
  ingredient: WithId<Ingredient>;
  labels: WithId<Label>[];
  ready: boolean;
  onMerge: (duplicates: WithId<Ingredient>[]) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  const recipes = useRecipes(householdId);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<readonly string[]>([]);

  const others = useMemo(() => ingredients.data.filter((i) => i.id !== ingredient.id), [ingredients.data, ingredient.id]);
  const searching = normalizeName(text) !== '';
  const found = useMemo(
    () => (searching ? suggestIngredients(text, others, 8) : resemblingItems(ingredient.name, others)),
    [searching, text, others, ingredient.name],
  );
  const duplicates = others.filter((other) => picked.includes(other.id));
  // What was chosen in an earlier search stays in sight.
  const shown = [...duplicates.filter((other) => !found.includes(other)), ...found];

  /** Helps to tell which one is the duplicate. */
  function describe(other: WithId<Ingredient>): string {
    const names = labels.filter((label) => other.labelIds.includes(label.id)).map((label) => label.name);
    const count = recipesUsing(recipes.data, other.id).length;
    return [names.join(', ') || t(other.fitsNoLabel ? 'labels.other' : 'labels.none'), count > 0 ? t('item.recipeCount', { count }) : ''].filter(Boolean).join(' · ');
  }

  return (
    <SheetPage
      {...page}
      title={t('item.merge')}
      subtitle={t('item.mergeHint', { name: ingredient.name })}
      footer={
        <Button
          title={t('item.mergeInto', { name: ingredient.name })}
          disabled={!ready || duplicates.length === 0}
          onPress={() => onMerge(duplicates)}
        />
      }
    >
      <View style={styles.groups}>
        <Input value={text} onChangeText={setText} placeholder={t('item.search')} accessibilityLabel={t('item.search')} />
        {shown.length > 0 && (
          <Section title={t(searching ? 'nav.articles' : 'item.similar')}>
            <Card>
              {shown.map((other) => (
                <Row
                  key={other.id}
                  title={other.name}
                  detail={describe(other)}
                  leading={<SelectionMark selected={picked.includes(other.id)} />}
                  accessibilityRole="checkbox"
                  checked={picked.includes(other.id)}
                  onPress={() => setPicked(toggled(picked, other.id))}
                />
              ))}
            </Card>
          </Section>
        )}
        {searching && shown.length === 0 && <Text style={styles.hint}>{t('common.noMatches')}</Text>}
      </View>
    </SheetPage>
  );
}

/** Search for an item, or create it. */
export function ChooseItemPage({
  householdId,
  title,
  hint,
  exclude,
  onChoose,
  ...page
}: StepProps & {
  householdId: string;
  title: string;
  hint: string;
  exclude: string;
  onChoose: (ingredient: { id: string; name: string }) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  const [text, setText] = useState('');
  const { match, found, resembling } = searchItems(text, ingredients.data);
  const choices = [...found, ...resembling].filter((i) => i.id !== exclude).slice(0, 8);
  const canCreate = normalizeName(text) !== '' && !match && ingredients.loaded;
  return (
    <SheetPage {...page} title={title}>
      <View style={styles.groups}>
        <Text style={styles.hint}>{hint}</Text>
        <Input value={text} onChangeText={setText} autoFocus placeholder={t('item.search')} accessibilityLabel={t('item.search')} />
        {(choices.length > 0 || canCreate) && (
          <Card>
            {choices.map((ingredient) => (
              <Row key={ingredient.id} title={ingredient.name} onPress={() => onChoose(ingredient)} />
            ))}
            {canCreate && (
              <Row
                title={t('items.create', { name: text.trim() })}
                icon="add"
                tone="accent"
                onPress={() => onChoose({ id: createIngredient(householdId, text), name: text.trim() })}
              />
            )}
          </Card>
        )}
      </View>
    </SheetPage>
  );
}

const useStyles = createStyles((colors) => ({
  groups: { gap: spacing.l },
  hint: { color: colors.muted },
  add: { flexDirection: 'row', gap: spacing.s },
  input: { flex: 1 },
  // As high as the row, without making it higher.
  remove: { width: 48, height: 48, marginVertical: -spacing.m, marginRight: -spacing.l, alignItems: 'center', justifyContent: 'center' },
}));
