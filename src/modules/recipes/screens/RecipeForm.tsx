import { usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Keyboard, Text, View } from 'react-native';
import Animated, { type AnimatedRef } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, RecipeDraft, WithId } from '../../../../schema';
import { ArticleSheet } from '../../../catalog/ArticleSheet';
import { addAlias, createIngredient } from '../../../catalog/api';
import { useI18n } from '../../../i18n';
import { normalizeName } from '../../../lib/catalog';
import { Card, KeyboardAvoid, Row, Stepper, type InputRef } from '../../../ui/components';
import { useLayout } from '../../../ui/layout';
import { Alert } from '../../../ui/messages';
import { createStyles, spacing } from '../../../ui/theme';
import { minutesFromText } from '../duration';
import {
  aliasesToLearn,
  buildRecipe,
  editedLine,
  initialFields,
  initialLines,
  lineFromText,
  newIngredients,
  type EditorBase,
  type EditorLine,
  type EditorTarget,
} from '../editor';
import { useLines, type LineType, type Lines } from '../useLines';
import { useReveal } from '../useReveal';
import { AssignmentSheet } from './AssignmentSheet';
import { IngredientInfo } from './IngredientInfo';
import { LineList } from './LineList';
import { PlainInput } from './PlainInput';
import { RecipeFormDetails, type Details } from './RecipeFormDetails';
import { RecipeFormHeader } from './RecipeFormHeader';

/** An unchanged step stays exactly as it was imported. */
const stepType: LineType<string> = {
  read: (text, previous) => (text === previous ? previous : text.trim()),
  write: (step) => step,
};

/** Confirmation before an action that leaves the form without saving (discard, delete). */
export interface DangerAction {
  title: string;
  question: string;
  detail: string;
  confirm: string;
  onConfirm: () => void;
}

/**
 * The recipe form: creates recipes by hand, reviews imported drafts and edits saved recipes. It looks like the recipe
 * it creates: name, ingredients, steps, and everything optional at the end. Changes stay local until they are saved.
 *
 * The keyboard leads through it: Enter in the name jumps to the ingredients, Enter in a line creates the next one, Enter
 * in an empty ingredient jumps to the preparation.
 */
export function RecipeForm({
  householdId,
  base,
  catalog,
  onSave,
  danger,
  onImport,
  leftOut,
  autoFocusName,
}: {
  householdId: string;
  base: EditorBase;
  catalog: WithId<Ingredient>[];
  onSave: (recipe: Omit<Recipe, 'createdAt'>) => void;
  danger?: DangerAction;
  /** Only when creating: as long as nothing is typed, the form offers the import from a link. */
  onImport?: () => void;
  /** Only for a draft: what was in the source but cannot be saved. */
  leftOut?: RecipeDraft['leftOut'];
  autoFocusName?: boolean;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { wide } = useLayout();
  const headerHeight = useHeaderHeight();
  const { scrollRef, viewport, onScroll, reveal } = useReveal();

  const [initial] = useState(() => initialFields(base));
  const [name, setName] = useState(initial.name);
  const [nameMissing, setNameMissing] = useState(false);
  const [servings, setServings] = useState(initial.servings);
  const [details, setDetails] = useState<Details>({
    time: initial.totalMinutes ? String(initial.totalMinutes) : '',
    source: initial.source,
    note: initial.note,
    image: base.image,
  });

  const nameInput = useRef<InputRef>(null);
  const ingredientInput = useRef<InputRef>(null);
  const stepInput = useRef<InputRef>(null);

  const ingredientType = useMemo<LineType<EditorLine>>(
    () => ({
      read: (text, line) => (line ? editedLine(line, text, catalog) : lineFromText(text, catalog)),
      write: (line) => line.raw,
    }),
    [catalog],
  );
  const [initialIngredients] = useState(() => initialLines(base, catalog));
  const toSteps = useCallback(() => stepInput.current?.focus(), []);
  const ingredients = useLines(initialIngredients, ingredientType, {
    addInput: ingredientInput,
    reveal,
    onDone: toSteps,
  });
  const steps = useLines(initial.steps, stepType, { addInput: stepInput, reveal });

  const { dirty, leave } = useUnsavedChanges(
    // Compared with the state when the form was opened.
    JSON.stringify([name, servings, details, steps.values, ingredients.values.map((line) => [line.raw, line.target])]),
    name.trim() ? save : undefined,
  );

  function save() {
    if (!name.trim()) {
      setNameMissing(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      nameInput.current?.focus();
      return;
    }
    const lines = ingredients.values;
    const createdIds = new Map<string, string>();
    for (const ingredientName of newIngredients(lines)) {
      createdIds.set(normalizeName(ingredientName), createIngredient(householdId, ingredientName));
    }
    // Remember manual assignments so that the next recipe matches on its own.
    for (const { ingredientId, alias } of aliasesToLearn(lines, catalog)) addAlias(householdId, ingredientId, alias);
    const { time, source, note, image } = details;
    const totalMinutes = minutesFromText(time);
    const recipe = buildRecipe(
      { ...base, image },
      { name, servings, ...(totalMinutes ? { totalMinutes } : {}), source, note, steps: steps.values, lines },
      createdIds,
    );
    leave(() => onSave(recipe));
  }

  function confirmDanger(action: DangerAction) {
    Alert.alert(action.question, action.detail, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: action.confirm, style: 'destructive', onPress: () => leave(action.onConfirm) },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <RecipeFormHeader onSave={save} onImport={dirty ? undefined : onImport} />
      <KeyboardAvoid offset={headerHeight}>
        <View ref={viewport} style={styles.viewport}>
          <Animated.ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={onScroll}
          >
            <View>
              <Card>
                <PlainInput
                  ref={nameInput}
                  style={styles.name}
                  value={name}
                  onChangeText={(text) => {
                    setName(text);
                    setNameMissing(false);
                  }}
                  placeholder={t('form.namePlaceholder')}
                  accessibilityLabel={t('form.namePlaceholder')}
                  autoFocus={autoFocusName}
                  multiline
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => ingredientInput.current?.focus()}
                />
              </Card>
              {nameMissing && (
                <Text style={styles.error} accessibilityRole="alert">
                  {t('form.nameMissing')}
                </Text>
              )}
            </View>

            {leftOut && leftOut.tags.length + leftOut.headings.length > 0 && (
              <Card>
                <Row
                  title={t('leftOut.title')}
                  detail={[
                    leftOut.tags.length > 0 && t('leftOut.tags', { names: leftOut.tags.join(', ') }),
                    leftOut.headings.length > 0 &&
                      t('leftOut.headings', { names: [...new Set(leftOut.headings)].join(', ') }),
                  ]
                    .filter(Boolean)
                    .join('\n')}
                  icon="information-circle-outline"
                />
              </Card>
            )}

            <View style={wide ? styles.columns : styles.parts}>
              <View style={wide && styles.ingredientsColumn}>
                <IngredientsPart
                  householdId={householdId}
                  catalog={catalog}
                  lines={ingredients}
                  type={ingredientType}
                  addInput={ingredientInput}
                  scrollRef={scrollRef}
                  servings={servings}
                  statedYield={base.recipeYield}
                  onServings={setServings}
                />
              </View>
              <View style={[styles.parts, wide && styles.stepsColumn]}>
                <StepsPart lines={steps} addInput={stepInput} scrollRef={scrollRef} />
                <View>
                  <PartHeader title={t('form.details')} />
                  <RecipeFormDetails
                    value={details}
                    onChange={(change) => setDetails((current) => ({ ...current, ...change }))}
                  />
                </View>
                {danger && (
                  <Card>
                    <Row title={danger.title} icon="trash-outline" tone="danger" onPress={() => confirmDanger(danger)} />
                  </Card>
                )}
              </View>
            </View>
          </Animated.ScrollView>
        </View>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

/** Asks before unsaved changes are lost. `onSave`: only if the form can be saved. */
function useUnsavedChanges(snapshot: string, onSave: (() => void) | undefined) {
  const { t } = useI18n();
  const [pristine] = useState(snapshot);
  const dirty = snapshot !== pristine;
  const [released, setReleased] = useState(false);

  const disablePrevention = usePreventRemove(dirty && !released, ({ repeat }) => {
    Alert.alert(t('form.unsavedTitle'), t('form.unsavedText'), [
      { text: t('form.keepEditing'), style: 'cancel' },
      {
        text: t('common.discard'),
        style: 'destructive',
        onPress: () => {
          setReleased(true);
          repeat();
        },
      },
      ...(onSave ? [{ text: t('common.save'), onPress: onSave }] : []),
    ]);
  });

  /** Leaves the form on purpose, without asking about unsaved changes. */
  function leave(navigate: () => void) {
    // Otherwise the keyboard would stay open on the next screen.
    Keyboard.dismiss();
    setReleased(true);
    disablePrevention();
    navigate();
  }

  return { dirty, leave };
}

function PartHeader({ title, children }: { title: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.partHeader}>
      <Text style={styles.partTitle} accessibilityRole="header">
        {title}
      </Text>
      {children && <View style={styles.partActions}>{children}</View>}
    </View>
  );
}

function IngredientsPart({
  householdId,
  catalog,
  lines,
  type,
  addInput,
  scrollRef,
  servings,
  statedYield,
  onServings,
}: {
  householdId: string;
  catalog: WithId<Ingredient>[];
  lines: Lines<EditorLine>;
  type: LineType<EditorLine>;
  addInput: RefObject<InputRef | null>;
  scrollRef: AnimatedRef<Animated.ScrollView>;
  servings: number;
  /** What the source says, e.g. "12 pieces". */
  statedYield?: string;
  onServings: (servings: number) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  /** Line whose assignment to an item is being edited. */
  const [assigning, setAssigning] = useState<string | null>(null);
  /** Item whose sheet is open. Never at the same time as the assignment. */
  const [openedArticle, setOpenedArticle] = useState<string | null>(null);
  const { commit, remove } = lines;

  const assign = useCallback(
    (key: string, target: EditorTarget) => commit(key, (line) => ({ ...line, target })),
    [commit],
  );
  const renderInfo = useCallback(
    ({ key, value }: { key: string; value: EditorLine }, active: boolean) => (
      <IngredientInfo
        line={value}
        catalog={catalog}
        active={active}
        onAssign={() => {
          commit(key);
          setAssigning(key);
        }}
        onPick={(ingredientId) => assign(key, { type: 'existing', ingredientId })}
      />
    ),
    [catalog, commit, assign],
  );
  const label = useCallback(() => t('form.ingredientLabel'), [t]);
  const removeLabel = useCallback((line: string) => t('form.removeLineOf', { line }), [t]);

  const assigned = lines.lines.find((line) => line.key === assigning);
  const created = newIngredients(lines.values).filter(Boolean);
  // "4 servings" says nothing new next to a 4.
  const showYield = statedYield && !statedYield.match(/\d+/g)?.includes(String(servings));

  return (
    <>
      <PartHeader title={t('recipe.ingredients')}>
        <Text style={styles.muted}>{t('recipe.servings')}</Text>
        <Stepper value={servings} onChange={onServings} />
      </PartHeader>
      {showYield && <Text style={[styles.muted, styles.yield]}>{t('form.yield', { value: statedYield })}</Text>}
      <LineList
        state={lines}
        type={type}
        addInput={addInput}
        scrollRef={scrollRef}
        placeholder={lines.lines.length > 0 ? t('form.anotherIngredient') : t('form.ingredientPlaceholder')}
        label={label}
        removeLabel={removeLabel}
        renderInfo={renderInfo}
      />
      {created.length > 0 && (
        <Text style={[styles.muted, styles.newItems]}>
          {t('form.newItems', { count: created.length, names: created.join(', ') })}
        </Text>
      )}

      {assigned && (
        <AssignmentSheet
          key={assigned.key}
          line={assigned.value}
          catalog={catalog}
          onClose={() => setAssigning(null)}
          onSave={(target) => {
            assign(assigned.key, target);
            setAssigning(null);
          }}
          onOpenArticle={(target, ingredientId) => {
            // The assignment closes before the item sheet opens, never two modals on top of each other.
            assign(assigned.key, target);
            setAssigning(null);
            setOpenedArticle(ingredientId);
          }}
          onRemove={() => {
            remove(assigned.key);
            setAssigning(null);
          }}
        />
      )}
      {openedArticle && (
        <ArticleSheet householdId={householdId} ingredientId={openedArticle} onClose={() => setOpenedArticle(null)} />
      )}
    </>
  );
}

function StepsPart({
  lines,
  addInput,
  scrollRef,
}: {
  lines: Lines<string>;
  addInput: RefObject<InputRef | null>;
  scrollRef: AnimatedRef<Animated.ScrollView>;
}) {
  const { t } = useI18n();
  const label = useCallback((index: number) => t('form.stepLabel', { number: index + 1 }), [t]);
  const removeLabel = useCallback((line: string) => t('form.removeLineOf', { line }), [t]);
  return (
    <View>
      <PartHeader title={t('recipe.steps')} />
      <LineList
        state={lines}
        type={stepType}
        addInput={addInput}
        scrollRef={scrollRef}
        numbered
        placeholder={lines.lines.length > 0 ? t('form.nextStep') : t('form.firstStep')}
        label={label}
        removeLabel={removeLabel}
      />
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  viewport: { flex: 1 },
  content: { padding: spacing.l, paddingBottom: spacing.xl * 2, gap: spacing.l },
  muted: { fontSize: 15, color: colors.muted },
  name: { fontSize: 22, lineHeight: 28, fontWeight: '700', paddingVertical: spacing.l },
  error: { color: colors.danger, fontSize: 15, marginTop: spacing.s, marginLeft: spacing.l },
  parts: { gap: spacing.l },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl * 2 },
  ingredientsColumn: { width: 420 },
  stepsColumn: { flex: 1 },
  partHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginBottom: spacing.xs,
  },
  partTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  partActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  yield: { marginBottom: spacing.s },
  newItems: { marginTop: spacing.s, marginHorizontal: spacing.l },
}));
