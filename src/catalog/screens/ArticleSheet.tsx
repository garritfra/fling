import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import type { Ingredient, Label, Recipe, ShoppingItem, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useInstant } from '../../core/useInstant';
import { compareText, useI18n } from '../../i18n';
import { labelsInDefaultOrder } from '../../lib/lists';
import { offerUndo } from '../../lib/undo';
import { MovePage } from '../../modules/checklists/screens/MoveSheet';
import { useRecipes } from '../../modules/recipes/api';
import { recipesUsing } from '../../modules/recipes/resolve';
import { deleteShoppingItems, reassignShoppingItems, setChecked, useShoppingItems } from '../../modules/shopping/api';
import { groupByIngredient } from '../../modules/shopping/grouping';
import { OpenedEntries } from '../../modules/shopping/screens/OpenedEntries';
import { Button, Card, Chip, Row, Section, SwitchRow } from '../../ui/components';
import { ActionRows, MoreButton, SheetFrame, SheetPage } from '../../ui/sheets';
import { createStyles, spacing } from '../../ui/theme';
import { useAddToList, useArticleActions } from './actions';
import { AliasesPage, ChooseItemPage, LabelsPage, MergePage, RenamePage } from './ArticleSteps';
import { setIngredientLabel, updateIngredient, useIngredients, useLabels, useLists } from '../api';
import { NewLabelInput } from './NewLabelInput';

type Step = 'item' | 'labels' | 'aliases' | 'menu' | 'rename' | 'merge' | 'reassign' | 'move' | 'newList';

/** Where the back button leads. */
const PREVIOUS: Record<Step, Step> = {
  item: 'item',
  labels: 'item',
  aliases: 'item',
  menu: 'item',
  rename: 'menu',
  merge: 'menu',
  reassign: 'menu',
  move: 'menu',
  newList: 'move',
};

/**
 * The item sheet: everything about an item in one place. The shopping list, items tab and recipes all
 * open the same sheet. It first shows the item: its entries on the shopping list, its labels, aliases
 * and pantry setting, and the recipes that use it. Changing something is a step of its own.
 * Changes apply immediately, there is no save button.
 */
export function ArticleSheet({
  householdId,
  ingredientId,
  done = false,
  docked = false,
  onClose,
}: {
  householdId: string;
  ingredientId: string;
  /** Opened from the completed entries of the shopping list, so it is about those. */
  done?: boolean;
  /** Part of the screen instead of a sheet. */
  docked?: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { me } = useReadySession();
  const ingredients = useIngredients(householdId);
  const labels = useLabels(householdId);
  const lists = useLists(householdId);
  const items = useShoppingItems(householdId);
  const actions = useArticleActions(householdId);
  const addToList = useAddToList(householdId);
  const [step, setStep] = useState<Step>('item');

  const ingredient = ingredients.data.find((i) => i.id === ingredientId);
  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);
  const entries = items.data.filter((item) => item.ingredientId === ingredientId && !!item.checkedAt === done);

  const toItem = () => setStep('item');
  /** After an action on the shopping list: a sheet has done its job, next to the list the item stays. */
  const finish = docked ? toItem : onClose;
  const back = () => setStep(PREVIOUS[step]);
  const page = { onBack: back, onClose, docked };

  /** Closes the sheet and goes to another page. */
  function leaveTo(navigate: () => void) {
    onClose();
    navigate();
  }

  function removeEntries(removed: WithId<ShoppingItem>[], name: string) {
    offerUndo(t('undo.removed', { name }), deleteShoppingItems(householdId, removed));
  }

  function check() {
    finish();
    setChecked(householdId, entries, !done, me.id);
    offerUndo(t(done ? 'shopping.unchecked' : 'shopping.checked', { count: 1 }), () =>
      setChecked(householdId, entries, done, me.id),
    );
  }

  function content(item: WithId<Ingredient>) {
    switch (step) {
      case 'labels':
        return (
          <LabelsPage
            {...page}
            householdId={householdId}
            ingredient={item}
            labels={orderedLabels}
            onManage={() => leaveTo(() => router.push('/labels'))}
          />
        );
      case 'aliases':
        return <AliasesPage {...page} householdId={householdId} ingredient={item} />;
      case 'rename':
        return (
          <RenamePage
            {...page}
            name={item.name}
            // A name that is taken offers to merge into the other item. This one is then gone.
            onSave={(name) => {
              if (actions.rename(item, name, onClose)) toItem();
            }}
          />
        );
      case 'merge':
        return (
          <MergePage
            {...page}
            householdId={householdId}
            ingredient={item}
            labels={orderedLabels}
            ready={actions.ready}
            onMerge={(duplicates) => actions.merge(item, duplicates, toItem)}
          />
        );
      case 'reassign':
        return (
          <ChooseItemPage
            {...page}
            householdId={householdId}
            title={t('shopping.changeItem')}
            hint={t('shopping.changeItemHint')}
            exclude={item.id}
            onChoose={(target) => {
              finish();
              offerUndo(t('shopping.itemChanged', { name: target.name }), reassignShoppingItems(householdId, entries, target.id));
            }}
          />
        );
      case 'move':
      case 'newList':
        return (
          <MovePage
            {...page}
            source={{ type: 'shopping', items: entries }}
            creating={step === 'newList'}
            onCreate={() => setStep('newList')}
            onMoved={finish}
          />
        );
      case 'menu':
        return (
          <SheetPage {...page} title={item.name}>
            <ActionRows
              actions={[
                { title: t('common.rename'), icon: 'pencil-outline', chevron: true, onPress: () => setStep('rename') },
                { title: t('item.merge'), icon: 'git-merge-outline', chevron: true, onPress: () => setStep('merge') },
                ...(entries.length > 0
                  ? ([
                      {
                        title: t('shopping.changeItem'),
                        detail: t('shopping.changeItemDetail'),
                        icon: 'swap-horizontal-outline',
                        chevron: true,
                        onPress: () => setStep('reassign'),
                      },
                      {
                        title: t('move.toList'),
                        icon: 'arrow-forward-circle-outline',
                        chevron: true,
                        onPress: () => setStep('move'),
                      },
                      {
                        title: t('shopping.removeFromList'),
                        icon: 'remove-circle-outline',
                        onPress: () => {
                          finish();
                          removeEntries(entries, item.name);
                        },
                      },
                    ] as const)
                  : []),
                {
                  title: t('item.delete'),
                  icon: 'trash-outline',
                  danger: true,
                  disabled: !actions.ready,
                  onPress: () => actions.remove([item], onClose),
                },
              ]}
            />
          </SheetPage>
        );
      default:
        return (
          <ItemPage
            householdId={householdId}
            ingredient={item}
            labels={orderedLabels}
            entries={entries}
            done={done}
            docked={docked}
            // Without the shopping list, it would briefly look as if the item was not on it.
            loaded={items.loaded}
            onStep={setStep}
            onRemoveEntries={removeEntries}
            onCheck={check}
            onAdd={() => {
              finish();
              addToList(item);
            }}
            onClose={onClose}
          />
        );
    }
  }

  const shown = ingredient ? (
    content(ingredient)
  ) : (
    <SheetPage title={t('item.title')} docked={docked} onClose={onClose}>
      {ingredients.loaded && <Text style={styles.hint}>{t('item.gone')}</Text>}
    </SheetPage>
  );
  if (docked) return shown;
  return (
    <SheetFrame onBack={ingredient && step !== 'item' ? back : undefined} onClose={onClose}>
      {shown}
    </SheetFrame>
  );
}

/** The first page: what there is to know about the item, and the most likely next action. */
function ItemPage({
  householdId,
  ingredient,
  labels,
  entries,
  done,
  docked,
  loaded,
  onStep,
  onRemoveEntries,
  onCheck,
  onAdd,
  onClose,
}: {
  householdId: string;
  ingredient: WithId<Ingredient>;
  labels: WithId<Label>[];
  entries: WithId<ShoppingItem>[];
  done: boolean;
  docked: boolean;
  loaded: boolean;
  onStep: (step: Step) => void;
  onRemoveEntries: (entries: WithId<ShoppingItem>[], name: string) => void;
  onCheck: () => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const recipes = useRecipes(householdId);
  const { id, name, aliases, pantryStaple, labelIds } = ingredient;

  const [group] = groupByIngredient(entries, new Map([[id, ingredient]]));
  const labelNames = labels.filter((label) => labelIds.includes(label.id)).map((label) => label.name);
  /** Nothing to read yet, so the labels can be chosen right here. They stay while several are being chosen. */
  const [choosing] = useState(labelNames.length === 0);
  const usedIn = useMemo(
    () => recipesUsing(recipes.data, id).sort((a, b) => compareText(a.name, b.name, language)),
    [recipes.data, id, language],
  );

  const footer = !loaded ? undefined : group ? (
    <Button title={t(done ? 'shopping.uncheck' : 'shopping.check')} onPress={onCheck} />
  ) : (
    <Button title={t('item.addToList')} onPress={onAdd} />
  );

  return (
    <SheetPage
      title={name}
      docked={docked}
      action={<MoreButton label={t('common.more', { name })} onPress={() => onStep('menu')} />}
      onClose={onClose}
      footer={footer}
    >
      {group && (
        <OpenedEntries group={group} done={done} recipes={recipes.data} onClose={onClose} onRemove={onRemoveEntries} />
      )}
      {choosing && <LabelChips householdId={householdId} ingredient={ingredient} labels={labels} />}
      <View style={styles.group}>
        <Card>
          {!choosing && (
            <Row title={t('nav.labels')} detail={labelNames.join(', ') || t('labels.none')} chevron onPress={() => onStep('labels')} />
          )}
          <Row
            title={t('item.aliases')}
            detail={aliases.join(', ') || t('item.noAliases')}
            chevron
            onPress={() => onStep('aliases')}
          />
          <PantryRow value={pantryStaple} onChange={(value) => updateIngredient(householdId, id, { pantryStaple: value })} />
        </Card>
      </View>
      {usedIn.length > 0 && <UsedIn recipes={usedIn} onClose={onClose} />}
    </SheetPage>
  );
}

/** Reacts to the tap itself, not only once the value is stored. */
function PantryRow({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  const { t } = useI18n();
  const [shown, setShown] = useInstant(value);
  return (
    <SwitchRow
      title={t('items.pantry')}
      detail={t('item.pantryHint')}
      value={shown}
      onChange={(next) => {
        setShown(next);
        onChange(next);
      }}
    />
  );
}

function UsedIn({ recipes, onClose }: { recipes: WithId<Recipe>[]; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Section title={t('item.inRecipes', { count: recipes.length })}>
      <Card>
        {recipes.map((recipe) => (
          <Row
            key={recipe.id}
            title={recipe.name}
            chevron
            onPress={() => {
              onClose();
              router.push({ pathname: '/recipe/[id]', params: { id: recipe.id } });
            }}
          />
        ))}
      </Card>
    </Section>
  );
}

/** All labels as chips, for an item that has none yet. The last chip creates a new label. */
function LabelChips({
  householdId,
  ingredient,
  labels,
}: {
  householdId: string;
  ingredient: WithId<Ingredient>;
  labels: WithId<Label>[];
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [creating, setCreating] = useState(false);
  const change = (labelId: string, selected: boolean) => setIngredientLabel(householdId, ingredient.id, labelId, selected);
  return (
    <Section title={t('nav.labels')}>
      <View style={styles.chips}>
        {labels.map((label) => (
          <ToggleChip
            key={label.id}
            label={label.name}
            selected={ingredient.labelIds.includes(label.id)}
            onChange={(selected) => change(label.id, selected)}
          />
        ))}
        {!creating && (
          <Chip label={`+ ${t('labels.new')}`} accessibilityLabel={t('labels.new')} onPress={() => setCreating(true)} />
        )}
      </View>
      {creating && (
        <NewLabelInput
          householdId={householdId}
          labels={labels}
          onLabel={(labelId) => change(labelId, true)}
          onClose={() => setCreating(false)}
        />
      )}
    </Section>
  );
}

/** A chip for a stored value. It reacts to the tap itself, not only once the value is stored. */
function ToggleChip({ label, selected, onChange }: { label: string; selected: boolean; onChange: (selected: boolean) => void }) {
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

const useStyles = createStyles((colors) => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  hint: { color: colors.muted },
  group: { marginBottom: spacing.xl },
}));
