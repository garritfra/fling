import Ionicons from '@expo/vector-icons/Ionicons';
import { usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, Image, Keyboard, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Sortable, { type SortableGridDragEndParams, type SortableGridRenderItem } from 'react-native-sortables';
import type { Ingredient, Recipe, RecipeDraft, WithId } from '../../../../schema';
import { ArticleSheet } from '../../../catalog/ArticleSheet';
import { addAlias, createIngredient } from '../../../catalog/api';
import { useI18n } from '../../../i18n';
import { normalizeName } from '../../../lib/catalog';
import { Button, Input, KeyboardAvoid, Section, Stepper, type InputRef } from '../../../ui/components';
import { Alert } from '../../../ui/messages';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { minutesFromText } from '../duration';
import {
  aliasesToLearn,
  buildRecipe,
  editedLine,
  emptyLine,
  initialFields,
  initialLines,
  lineFromText,
  newIngredients,
  stepsFromText,
  stepsToText,
  type EditorBase,
  type EditorLine,
  type EditorTarget,
} from '../editor';
import { AssignmentSheet } from './AssignmentSheet';
import { IngredientRow, type Row } from './IngredientRow';

/** Space below a field that is scrolled into view, for the text that says what was recognized. */
const REVEAL_MARGIN = 40;

/** Confirmation before an action that leaves the form without saving (discard, delete). */
export interface DangerAction {
  title: string;
  question: string;
  detail: string;
  confirm: string;
  onConfirm: () => void;
}

/**
 * The recipe form: creates recipes by hand, reviews imported drafts and edits saved recipes.
 * Changes stay local until they are saved.
 *
 * The keyboard leads through it: Enter in the name jumps to the ingredients, Enter in an ingredient
 * creates the next one, Enter in an empty ingredient jumps to the preparation.
 */
export function RecipeForm({
  householdId,
  base,
  catalog,
  saveTitle,
  onSave,
  danger,
  onImport,
  leftOut,
  autoFocusName,
}: {
  householdId: string;
  base: EditorBase;
  catalog: WithId<Ingredient>[];
  saveTitle: string;
  onSave: (recipe: Omit<Recipe, 'createdAt'>) => void;
  danger?: DangerAction;
  /** Only when creating: as long as nothing is typed, the form offers the import. */
  onImport?: () => void;
  /** Only for a draft: what was in the source but cannot be saved. */
  leftOut?: RecipeDraft['leftOut'];
  autoFocusName?: boolean;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [initial] = useState(() => initialFields(base));
  const [name, setName] = useState(initial.name);
  const [servings, setServings] = useState(initial.servings);
  const [timeText, setTimeText] = useState(initial.totalMinutes ? String(initial.totalMinutes) : '');
  const [source, setSource] = useState(initial.source);
  const [note, setNote] = useState(initial.note);
  /** The image comes from the source. It cannot be chosen here, but removed. */
  const [image, setImage] = useState(base.image);
  const [stepsText, setStepsText] = useState(() => stepsToText(base.recipeInstructions));
  const [rows, setRows] = useState(() =>
    initialLines(base, catalog).map((line, index): Row => ({ key: `initial${index}`, text: line.raw, line })),
  );
  const addedRows = useRef(0);
  const newRow = (line: EditorLine): Row => ({ key: `added${addedRows.current++}`, text: line.raw, line });
  const [newLine, setNewLine] = useState('');
  /** Line whose assignment to an item is being edited. */
  const [assigning, setAssigning] = useState<string | null>(null);
  /** Item whose sheet is open. Never at the same time as the assignment. */
  const [openedArticle, setOpenedArticle] = useState<string | null>(null);

  const headerHeight = useHeaderHeight();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const inputs = useRef(new Map<string, InputRef>());
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const scrollOffset = useRef(0);
  const lastSubmit = useRef(0);
  const addInput = useRef<InputRef>(null);
  const stepsInput = useRef<InputRef>(null);

  const lines = useMemo(() => rows.map((row) => editedLine(row.line, row.text, catalog)), [rows, catalog]);
  const stepCount = stepsFromText(stepsText).length;
  const canSave = name.trim() !== '';

  // Unsaved changes: compared with the state when the form was opened.
  const snapshot = JSON.stringify([
    name,
    servings,
    timeText,
    source,
    note,
    image,
    stepsText,
    newLine.trim(),
    lines.map((line) => [line.raw, line.target]),
  ]);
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
      ...(canSave ? [{ text: t('common.save'), onPress: save }] : []),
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

  /**
   * Brings a field above the keyboard. On its own, the list only scrolls when a visible field gets
   * focus, not when a new line appears below or the field moves down.
   */
  const reveal = useCallback(
    (input: InputRef | null | undefined) => {
      const check = () => {
        const frame = viewport.current;
        if (!input || !frame) return;
        input.measureInWindow((_x, y, _width, height) => {
          frame.measureInWindow((_frameX, top, _frameWidth, frameHeight) => {
            const hidden = y + height + REVEAL_MARGIN - (top + frameHeight);
            if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollOffset.current + hidden, animated: true });
          });
        });
      };
      // Once right after the layout, once when the lines have moved into place.
      setTimeout(check, 60);
      setTimeout(check, 400);
    },
    [scrollRef],
  );

  /**
   * Focuses a newly inserted line. The sortable list first mounts new lines off screen and then moves
   * them into place; if the field got focus before that, the view would jump to the start of the
   * ingredients.
   */
  const focusRow = useCallback(
    (key: string) => {
      let tries = 0;
      const retry = () => tries++ < 20 && setTimeout(attempt, 30);
      const attempt = () => {
        const input = inputs.current.get(key);
        if (!input) return retry();
        input.measureInWindow((x) => {
          if (x > Dimensions.get('window').width) return retry();
          input.focus();
          reveal(input);
        });
      };
      attempt();
    },
    [reveal],
  );

  const register = useCallback((key: string, input: InputRef | null) => {
    if (input) inputs.current.set(key, input);
    else inputs.current.delete(key);
  }, []);

  const changeText = useCallback((key: string, text: string) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, text } : row)));
  }, []);

  /** Commits the text of the line, optionally with a manual assignment. An emptied line disappears. */
  const commit = useCallback(
    (key: string, target?: EditorTarget) => {
      setRows((current) =>
        current.flatMap((row) => {
          if (row.key !== key) return [row];
          if (!row.text.trim()) return [];
          const line = { ...editedLine(row.line, row.text, catalog), ...(target ? { target } : {}) };
          return [{ ...row, line, text: line.raw }];
        }),
      );
    },
    [catalog],
  );

  const removeRow = useCallback((key: string) => setRows((current) => current.filter((row) => row.key !== key)), []);

  const submitRow = useCallback((key: string, empty: boolean) => {
    // Some keyboards report Enter twice; that should not create two lines.
    if (Date.now() - lastSubmit.current < 300) return;
    lastSubmit.current = Date.now();
    // An empty line means "done with the ingredients"; it disappears as soon as the field loses focus.
    if (empty) {
      stepsInput.current?.focus();
      return;
    }
    const added = newRow(emptyLine);
    setRows((current) => {
      const index = current.findIndex((row) => row.key === key);
      return [...current.slice(0, index + 1), added, ...current.slice(index + 1)];
    });
    focusRow(added.key);
  }, [focusRow]);

  const openAssignment = useCallback(
    (key: string) => {
      commit(key);
      setAssigning(key);
    },
    [commit],
  );

  const pick = useCallback(
    (key: string, ingredientId: string) => commit(key, { type: 'existing', ingredientId }),
    [commit],
  );

  function addIngredient() {
    if (!newLine.trim()) {
      stepsInput.current?.focus();
      return;
    }
    setRows([...rows, newRow(lineFromText(newLine, catalog))]);
    setNewLine('');
    // The field moves down by the new line and should stay above the keyboard.
    reveal(addInput.current);
  }

  function reordered({ fromIndex, toIndex, data }: SortableGridDragEndParams<Row>) {
    if (fromIndex === toIndex) return;
    setRows((current) => data.map((moved) => current.find((row) => row.key === moved.key) ?? moved));
  }

  function save() {
    // Input in the ingredient field that is not confirmed yet is included.
    const allLines = [...lines.filter((line) => line.raw), ...(newLine.trim() ? [lineFromText(newLine, catalog)] : [])];
    const createdIds = new Map<string, string>();
    for (const ingredientName of newIngredients(allLines)) {
      createdIds.set(normalizeName(ingredientName), createIngredient(householdId, ingredientName));
    }
    // Remember manual assignments so that the next recipe matches on its own.
    for (const { ingredientId, alias } of aliasesToLearn(allLines, catalog)) addAlias(householdId, ingredientId, alias);
    const totalMinutes = minutesFromText(timeText);
    const recipe = buildRecipe(
      { ...base, image },
      {
        name,
        servings,
        ...(totalMinutes ? { totalMinutes } : {}),
        source,
        note,
        steps: stepsFromText(stepsText),
        lines: allLines,
      },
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

  const renderRow = useCallback<SortableGridRenderItem<Row>>(
    ({ item }) => (
      <IngredientRow
        row={item}
        catalog={catalog}
        register={register}
        onChangeText={changeText}
        onBlur={commit}
        onSubmit={submitRow}
        onAssign={openAssignment}
        onPick={pick}
        onRemove={removeRow}
      />
    ),
    [catalog, register, changeText, commit, submitRow, openAssignment, pick, removeRow],
  );

  const assigningIndex = rows.findIndex((row) => row.key === assigning);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoid offset={headerHeight}>
        <View ref={viewport} style={styles.viewport}>
          <Animated.ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={(event) => {
              scrollOffset.current = event.nativeEvent.contentOffset.y;
            }}
          >
            {image ? (
              <View>
                <Image source={{ uri: image }} style={styles.image} />
                <Pressable
                  style={styles.removeImage}
                  accessibilityRole="button"
                  accessibilityLabel={t('form.removeImage')}
                  onPress={() => setImage(undefined)}
                >
                  <Ionicons name="trash-outline" size={22} color={colors.danger} />
                </Pressable>
              </View>
            ) : (
              base.image && (
                <Pressable style={styles.restoreImage} accessibilityRole="button" onPress={() => setImage(base.image)}>
                  <Ionicons name="arrow-undo-outline" size={18} color={colors.primary} />
                  <Text style={styles.importText}>{t('form.restoreImage')}</Text>
                </Pressable>
              )
            )}
            <View style={styles.body}>
              {onImport && !dirty && (
                <Pressable style={styles.importLink} hitSlop={8} accessibilityRole="link" onPress={onImport}>
                  <Ionicons name="download-outline" size={18} color={colors.primary} />
                  <Text style={styles.importText}>{t('import.title')}</Text>
                </Pressable>
              )}

              {leftOut && leftOut.tags.length + leftOut.headings.length > 0 && (
                <View style={styles.leftOut}>
                  <Ionicons name="information-circle-outline" size={20} color={colors.muted} />
                  <View style={styles.leftOutText}>
                    <Text style={styles.leftOutTitle}>{t('leftOut.title')}</Text>
                    {leftOut.tags.length > 0 && (
                      <Text style={styles.muted}>{t('leftOut.tags', { names: leftOut.tags.join(', ') })}</Text>
                    )}
                    {leftOut.headings.length > 0 && (
                      <Text style={styles.muted}>
                        {t('leftOut.headings', { names: [...new Set(leftOut.headings)].join(', ') })}
                      </Text>
                    )}
                  </View>
                </View>
              )}

              <Section title={t('common.name')}>
                <Input
                  value={name}
                  onChangeText={setName}
                  placeholder={t('form.namePlaceholder')}
                  autoFocus={autoFocusName}
                  multiline
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => addInput.current?.focus()}
                />
              </Section>

              <View style={styles.facts}>
                <View style={styles.fact}>
                  <View style={styles.factText}>
                    <Text style={styles.factLabel}>{t('recipe.servings')}</Text>
                    {base.recipeYield && <Text style={styles.muted}>{t('form.yield', { value: base.recipeYield })}</Text>}
                  </View>
                  <Stepper value={servings} onChange={setServings} />
                </View>
                <View style={styles.fact}>
                  <View style={styles.factText}>
                    <Text style={styles.factLabel}>{t('form.time')}</Text>
                    <Text style={styles.muted}>{t('form.timeHint')}</Text>
                  </View>
                  <Input
                    style={styles.time}
                    value={timeText}
                    onChangeText={(text) => setTimeText(text.replace(/\D/g, ''))}
                    placeholder="–"
                    keyboardType="number-pad"
                    maxLength={4}
                    accessibilityLabel={t('form.timeLabel')}
                  />
                  <Text style={styles.timeUnit}>min</Text>
                </View>
              </View>

              <Section title={t('recipe.ingredients')}>
                {rows.length > 0 && (
                  <Sortable.Grid
                    columns={1}
                    data={rows}
                    keyExtractor={rowKey}
                    renderItem={renderRow}
                    rowGap={spacing.s}
                    customHandle
                    dragActivationDelay={0}
                    activeItemScale={1.02}
                    overDrag="none"
                    scrollableRef={scrollRef}
                    onDragEnd={reordered}
                  />
                )}
                <Input
                  ref={addInput}
                  style={styles.addLine}
                  value={newLine}
                  onChangeText={setNewLine}
                  placeholder={rows.length > 0 ? t('form.anotherIngredient') : t('form.ingredientPlaceholder')}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={addIngredient}
                />
                {lines.some((line) => line.target.type === 'new' && line.raw) && (
                  <Text style={styles.muted}>{t('form.newHint')}</Text>
                )}
              </Section>

              <Section title={t('recipe.steps')}>
                <Input
                  ref={stepsInput}
                  style={styles.steps}
                  value={stepsText}
                  onChangeText={setStepsText}
                  placeholder={t('form.stepsPlaceholder')}
                  multiline
                  textAlignVertical="top"
                />
                <Text style={styles.muted}>
                  {stepCount > 1
                    ? t('form.stepCount', { count: stepCount })
                    : t('form.stepsHint')}
                </Text>
              </Section>

              <Section title={t('form.source')}>
                <Input
                  value={source}
                  onChangeText={setSource}
                  placeholder={t('form.sourcePlaceholder')}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Section>

              <Section title={t('form.note')}>
                <Input
                  style={styles.note}
                  value={note}
                  onChangeText={setNote}
                  placeholder={t('form.notePlaceholder')}
                  multiline
                  textAlignVertical="top"
                />
              </Section>

              {danger && <Button title={danger.title} variant="danger" onPress={() => confirmDanger(danger)} />}
            </View>
          </Animated.ScrollView>
        </View>

        <View style={styles.footer}>
          <Button title={saveTitle} disabled={!canSave} onPress={save} />
        </View>
      </KeyboardAvoid>

      {assigning !== null && assigningIndex >= 0 && (
        <AssignmentSheet
          key={assigning}
          line={lines[assigningIndex]}
          catalog={catalog}
          onClose={() => setAssigning(null)}
          onSave={(target) => {
            commit(assigning, target);
            setAssigning(null);
          }}
          onOpenArticle={(target, ingredientId) => {
            // The assignment closes before the item sheet opens, never two modals on top of each other.
            commit(assigning, target);
            setAssigning(null);
            setOpenedArticle(ingredientId);
          }}
          onRemove={() => {
            setRows(rows.filter((row) => row.key !== assigning));
            setAssigning(null);
          }}
        />
      )}

      {openedArticle && (
        <ArticleSheet householdId={householdId} ingredientId={openedArticle} onClose={() => setOpenedArticle(null)} />
      )}
    </SafeAreaView>
  );
}

function rowKey(row: Row): string {
  return row.key;
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  viewport: { flex: 1 },
  content: { paddingBottom: spacing.xl },
  image: { width: '100%', height: 180, backgroundColor: colors.border },
  body: { padding: spacing.l },
  muted: { color: colors.muted },
  importLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    marginBottom: spacing.l,
  },
  importText: { color: colors.primary, fontWeight: '600' },
  leftOut: {
    flexDirection: 'row',
    gap: spacing.m,
    padding: spacing.m,
    marginBottom: spacing.xl,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  leftOutText: { flex: 1, gap: 2 },
  leftOutTitle: { fontWeight: '600', color: colors.text },
  facts: { gap: spacing.m, marginBottom: spacing.xl },
  fact: { flexDirection: 'row', alignItems: 'center' },
  factText: { flex: 1, marginRight: spacing.m },
  factLabel: { fontSize: 17, fontWeight: '600', color: colors.text },
  time: { width: 72, textAlign: 'center', paddingVertical: spacing.s },
  timeUnit: { color: colors.muted, marginLeft: spacing.s },
  removeImage: {
    position: 'absolute',
    right: spacing.m,
    bottom: spacing.m,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: colors.surface,
  },
  restoreImage: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, minHeight: 48, paddingHorizontal: spacing.l },
  // Aligned with the text fields of the lines, which have the handle on the left.
  addLine: { marginLeft: 24 + spacing.s },
  steps: { minHeight: 180 },
  note: { minHeight: 80 },
  footer: {
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
}));
