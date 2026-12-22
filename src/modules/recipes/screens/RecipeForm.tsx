import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { memo, useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Dimensions, Image, Keyboard, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Sortable, { type SortableGridDragEndParams, type SortableGridRenderItem } from 'react-native-sortables';
import type { Ingredient, Recipe, WithId } from '../../../../schema';
import { ArticleSheet } from '../../../catalog/ArticleSheet';
import { addAlias, createIngredient } from '../../../catalog/api';
import { normalizeName } from '../../../lib/catalog';
import { formatAmount } from '../../../lib/units';
import { Button, Input, KeyboardAvoid, Section, Stepper, type InputRef } from '../../../ui/components';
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
  similarIngredients,
  stepsFromText,
  stepsToText,
  targetForName,
  type EditorBase,
  type EditorLine,
  type EditorTarget,
} from '../editor';

/**
 * Eine Zutatenzeile im Formular. `line` ist der Stand beim letzten Verlassen des Felds, `text` das,
 * was gerade im Feld steht – was daraus wird, sagt `editedLine`.
 */
interface Row {
  key: string;
  text: string;
  line: EditorLine;
}

/** Platz unter einem Feld, das in den sichtbaren Bereich geholt wird – für die Angabe, was erkannt wurde. */
const REVEAL_MARGIN = 40;


/** Rückfrage vor einer Aktion, die das Formular verlässt, ohne zu speichern (verwerfen, löschen). */
export interface DangerAction {
  title: string;
  question: string;
  detail: string;
  confirm: string;
  onConfirm: () => void;
}

/**
 * Das Rezept-Formular: legt Rezepte von Hand an, prüft importierte Entwürfe und bearbeitet
 * gespeicherte. Änderungen bleiben lokal, bis gespeichert wird.
 *
 * Die Tastatur führt hindurch: Enter im Namen springt zu den Zutaten, Enter in einer Zutat legt die
 * nächste an, Enter in einer leeren Zutat springt in die Zubereitung.
 */
export function RecipeForm({
  householdId,
  base,
  catalog,
  saveTitle,
  onSave,
  danger,
  onImport,
  autoFocusName,
}: {
  householdId: string;
  base: EditorBase;
  catalog: WithId<Ingredient>[];
  saveTitle: string;
  onSave: (recipe: Omit<Recipe, 'createdAt'>) => void;
  danger?: DangerAction;
  /** Nur beim Anlegen: Solange nichts getippt ist, bietet das Formular den Import per Link an. */
  onImport?: () => void;
  autoFocusName?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [initial] = useState(() => initialFields(base));
  const [name, setName] = useState(initial.name);
  const [servings, setServings] = useState(initial.servings);
  const [timeText, setTimeText] = useState(initial.totalMinutes ? String(initial.totalMinutes) : '');
  const [source, setSource] = useState(initial.source);
  const [note, setNote] = useState(initial.note);
  const [stepsText, setStepsText] = useState(() => stepsToText(base.recipeInstructions));
  const [rows, setRows] = useState(() =>
    initialLines(base, catalog).map((line, index): Row => ({ key: `initial${index}`, text: line.raw, line })),
  );
  const addedRows = useRef(0);
  const newRow = (line: EditorLine): Row => ({ key: `added${addedRows.current++}`, text: line.raw, line });
  const [newLine, setNewLine] = useState('');
  /** Zeile, deren Zuordnung zum Artikel gerade bearbeitet wird. */
  const [assigning, setAssigning] = useState<string | null>(null);
  /** Artikel, dessen Blatt offen ist. Nie gleichzeitig mit der Zuordnung. */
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

  // Ungespeicherte Änderungen: Der Stand beim Öffnen ist der Vergleich.
  const snapshot = JSON.stringify([
    name,
    servings,
    timeText,
    source,
    note,
    stepsText,
    newLine.trim(),
    lines.map((line) => [line.raw, line.target]),
  ]);
  const [pristine] = useState(snapshot);
  const dirty = snapshot !== pristine;
  const [released, setReleased] = useState(false);

  const disablePrevention = usePreventRemove(dirty && !released, ({ repeat }) => {
    Alert.alert('Änderungen speichern?', 'Du hast das Rezept geändert, aber noch nicht gespeichert.', [
      { text: 'Weiter schreiben', style: 'cancel' },
      {
        text: 'Verwerfen',
        style: 'destructive',
        onPress: () => {
          setReleased(true);
          repeat();
        },
      },
      ...(canSave ? [{ text: 'Speichern', onPress: save }] : []),
    ]);
  });

  /** Das Formular gewollt verlassen – ohne Rückfrage nach ungespeicherten Änderungen. */
  function leave(navigate: () => void) {
    // Sonst bliebe die Tastatur auf dem nächsten Bildschirm stehen.
    Keyboard.dismiss();
    setReleased(true);
    disablePrevention();
    navigate();
  }

  /**
   * Holt ein Feld über die Tastatur. Von selbst scrollt die Liste nur, wenn ein sichtbares Feld den
   * Cursor bekommt – nicht, wenn eine neue Zeile unterhalb entsteht oder das Feld nach unten rutscht.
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
      // Einmal gleich nach dem Layout, einmal, wenn die Zeilen ihren Platz eingenommen haben.
      setTimeout(check, 60);
      setTimeout(check, 400);
    },
    [scrollRef],
  );

  /**
   * Setzt den Cursor in eine frisch eingefügte Zeile. Die sortierbare Liste hängt neue Zeilen erst
   * außerhalb des Bildschirms ein und rückt sie dann an ihren Platz; bekäme das Feld den Cursor
   * vorher, spränge die Ansicht an den Anfang der Zutaten.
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

  /** Übernimmt den Text der Zeile, auf Wunsch mit einer Zuordnung von Hand. Eine geleerte Zeile verschwindet. */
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

  const submitRow = useCallback((key: string, empty: boolean) => {
    // Manche Tastaturen melden ein Enter doppelt; daraus sollen nicht zwei Zeilen werden.
    if (Date.now() - lastSubmit.current < 300) return;
    lastSubmit.current = Date.now();
    // Eine leere Zeile heißt „fertig mit den Zutaten“; sie verschwindet, sobald das Feld den Cursor abgibt.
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
    // Das Feld rutscht um die neue Zeile nach unten und soll über der Tastatur bleiben.
    reveal(addInput.current);
  }

  function reordered({ fromIndex, toIndex, data }: SortableGridDragEndParams<Row>) {
    if (fromIndex === toIndex) return;
    setRows((current) => data.map((moved) => current.find((row) => row.key === moved.key) ?? moved));
  }

  function save() {
    // Eine noch nicht bestätigte Eingabe im Zutatenfeld gehört dazu.
    const allLines = [...lines.filter((line) => line.raw), ...(newLine.trim() ? [lineFromText(newLine, catalog)] : [])];
    const createdIds = new Map<string, string>();
    for (const ingredientName of newIngredients(allLines)) {
      createdIds.set(normalizeName(ingredientName), createIngredient(householdId, ingredientName));
    }
    // Von Hand getroffene Zuordnungen merken, damit das nächste Rezept von selbst trifft.
    for (const { ingredientId, alias } of aliasesToLearn(allLines, catalog)) addAlias(householdId, ingredientId, alias);
    const totalMinutes = minutesFromText(timeText);
    const recipe = buildRecipe(
      base,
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
      { text: 'Abbrechen', style: 'cancel' },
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
      />
    ),
    [catalog, register, changeText, commit, submitRow, openAssignment, pick],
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
            {base.image && <Image source={{ uri: base.image }} style={styles.image} />}
            <View style={styles.body}>
              {onImport && !dirty && (
                <Pressable style={styles.importLink} hitSlop={8} accessibilityRole="link" onPress={onImport}>
                  <Ionicons name="link-outline" size={18} color={colors.primary} />
                  <Text style={styles.importText}>Aus Link importieren</Text>
                </Pressable>
              )}

              <Section title="Name">
                <Input
                  value={name}
                  onChangeText={setName}
                  placeholder="z. B. Linsensuppe"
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
                    <Text style={styles.factLabel}>Portionen</Text>
                    {base.recipeYield && <Text style={styles.muted}>Angabe im Rezept: {base.recipeYield}</Text>}
                  </View>
                  <Stepper value={servings} onChange={setServings} />
                </View>
                <View style={styles.fact}>
                  <View style={styles.factText}>
                    <Text style={styles.factLabel}>Zeit</Text>
                    <Text style={styles.muted}>Insgesamt, in Minuten</Text>
                  </View>
                  <Input
                    style={styles.time}
                    value={timeText}
                    onChangeText={(text) => setTimeText(text.replace(/\D/g, ''))}
                    placeholder="–"
                    keyboardType="number-pad"
                    maxLength={4}
                    accessibilityLabel="Zeit in Minuten"
                  />
                  <Text style={styles.timeUnit}>min</Text>
                </View>
              </View>

              <Section title="Zutaten">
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
                  placeholder={rows.length > 0 ? 'Weitere Zutat' : 'Zutat, z. B. 200 g Mehl'}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={addIngredient}
                />
                {lines.some((line) => line.target.type === 'new' && line.raw) && (
                  <Text style={styles.muted}>
                    „neu“: Diesen Artikel gibt es noch nicht. Er wird beim Speichern angelegt. Tippe die Angabe unter
                    einer Zeile an, um sie einem anderen Artikel zuzuordnen.
                  </Text>
                )}
              </Section>

              <Section title="Zubereitung">
                <Input
                  ref={stepsInput}
                  style={styles.steps}
                  value={stepsText}
                  onChangeText={setStepsText}
                  placeholder="Ein Schritt pro Absatz"
                  multiline
                  textAlignVertical="top"
                />
                <Text style={styles.muted}>
                  {stepCount > 1
                    ? `${stepCount} Schritte im Kochmodus`
                    : 'Jeder Absatz wird im Kochmodus ein eigener Schritt.'}
                </Text>
              </Section>

              <Section title="Quelle">
                <Input
                  value={source}
                  onChangeText={setSource}
                  placeholder="Link oder z. B. Kochbuch, S. 84"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Section>

              <Section title="Notiz">
                <Input
                  style={styles.note}
                  value={note}
                  onChangeText={setNote}
                  placeholder="Tipps, Abwandlungen …"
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
            // Die Zuordnung schließt, bevor das Artikel-Blatt aufgeht – nie zwei Modals übereinander.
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

/** Eine Zutatenzeile: das Textfeld und darunter klein, was erkannt wurde. */
const IngredientRow = memo(function IngredientRow({
  row,
  catalog,
  register,
  onChangeText,
  onBlur,
  onSubmit,
  onAssign,
  onPick,
}: {
  row: Row;
  catalog: WithId<Ingredient>[];
  register: (key: string, input: InputRef | null) => void;
  onChangeText: (key: string, text: string) => void;
  onBlur: (key: string) => void;
  onSubmit: (key: string, empty: boolean) => void;
  onAssign: (key: string) => void;
  onPick: (key: string, ingredientId: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { key, text } = row;
  const line = useMemo(() => editedLine(row.line, row.text, catalog), [row, catalog]);
  const { target } = line;
  const ref = useCallback((input: InputRef | null) => register(key, input), [register, key]);

  const articleName =
    target.type === 'new' ? target.name : (catalog.find((i) => i.id === target.ingredientId)?.name ?? '');
  // Nur ein Vorschlag: Zugeordnet wird erst, wenn er angetippt wird.
  const suggestion = useMemo(
    () => (target.type === 'new' && target.name ? similarIngredients(target.name, catalog)[0] : undefined),
    [target, catalog],
  );
  const recognized = [
    line.amount !== undefined ? formatAmount(line.amount, line.unit ?? 'stk') : undefined,
    articleName,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.row}>
      {/* Gezogen wird nur am Griff – das Textfeld bleibt zum Tippen frei. */}
      <Sortable.Handle style={styles.handle}>
        <Ionicons name="reorder-three" size={24} color={colors.muted} />
      </Sortable.Handle>
      <View style={styles.rowBody}>
        <Input
          ref={ref}
          value={text}
          onChangeText={(value) => onChangeText(key, value)}
          onBlur={() => onBlur(key)}
          placeholder="Zutat, z. B. 200 g Mehl"
          multiline
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => onSubmit(key, text.trim() === '')}
        />
        {text.trim() !== '' && (
          <View style={styles.info}>
            <Pressable
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Artikel zu „${line.raw}“ ändern`}
              onPress={() => onAssign(key)}
            >
              <Text style={styles.recognized}>
                {recognized}
                {target.type === 'new' && <Text style={styles.newMark}>{recognized ? ' · ' : ''}neu</Text>}
              </Text>
            </Pressable>
            {suggestion && (
              <Pressable
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`„${line.raw}“ dem Artikel ${suggestion.name} zuordnen`}
                onPress={() => onPick(key, suggestion.id)}
              >
                <Text style={styles.suggestion}>oder {suggestion.name}?</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
});

/** Zu welchem Artikel eine Zeile gehört. Der Text der Zeile wird direkt im Formular geändert. */
function AssignmentSheet({
  line,
  catalog,
  onClose,
  onSave,
  onOpenArticle,
  onRemove,
}: {
  line: EditorLine;
  catalog: WithId<Ingredient>[];
  onClose: () => void;
  onSave: (target: EditorTarget) => void;
  /** Übernimmt die Zuordnung wie „Fertig“ und öffnet danach das Artikel-Blatt. */
  onOpenArticle: (target: EditorTarget, ingredientId: string) => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const lineTarget = line.target;
  const insets = useSafeAreaInsets();
  /** Vom Nutzer geänderter Artikelname; `null` heißt: wie in der Zeile. */
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);

  const lineName =
    lineTarget.type === 'new' ? lineTarget.name : (catalog.find((i) => i.id === lineTarget.ingredientId)?.name ?? '');
  const name = nameOverride ?? lineName;
  const target: EditorTarget = pickedId
    ? { type: 'existing', ingredientId: pickedId }
    : nameOverride === null
      ? lineTarget
      : targetForName(name, catalog);

  const currentId = target.type === 'existing' ? target.ingredientId : undefined;
  const candidates = useMemo(() => {
    const filter = normalizeName(name);
    if (!filter) return [];
    const current = catalog.find((i) => i.id === currentId);
    // Erst das Ähnliche, dann alles, in dem der Text irgendwo vorkommt.
    const found = [
      ...similarIngredients(name, catalog),
      ...catalog.filter((i) => [i.nameNormalized, ...i.aliases].some((n) => n.includes(filter))),
    ].filter((i) => i.id !== currentId);
    return [...new Set([...(current ? [current] : []), ...found])].slice(0, 5);
  }, [catalog, name, currentId]);

  const valid = target.type === 'existing' || target.name !== '';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoid style={styles.backdrop}>
        <ScrollView
          style={styles.sheet}
          // Der letzte Knopf liegt nicht unter der Systemleiste.
          contentContainerStyle={[styles.sheetContent, { paddingBottom: spacing.xl + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.sheetTitle}>{line.raw}</Text>

          <Section title="Artikel">
            <Input
              value={name}
              onChangeText={(value) => {
                setNameOverride(value);
                setPickedId(null);
              }}
              placeholder="Name des Artikels"
            />
            {candidates.map((candidate) => (
              <Pressable
                key={candidate.id}
                style={styles.candidate}
                onPress={() => {
                  setPickedId(candidate.id);
                  setNameOverride(candidate.name);
                }}
              >
                <Text style={styles.candidateName}>{candidate.name}</Text>
                {candidate.id === currentId && <Ionicons name="checkmark" size={20} color={colors.primary} />}
              </Pressable>
            ))}
            {target.type === 'new' && target.name !== '' && (
              <Text style={styles.muted}>
                „{target.name}“ gibt es noch nicht. Der Artikel wird beim Speichern angelegt.
              </Text>
            )}
            {target.type === 'existing' && (
              <Button
                title="Artikel öffnen"
                variant="secondary"
                onPress={() => onOpenArticle(target, target.ingredientId)}
              />
            )}
          </Section>

          <Button title="Fertig" disabled={!valid} onPress={() => onSave(target)} />
          <Button title="Zeile entfernen" variant="danger" onPress={onRemove} />
          <Button title="Abbrechen" variant="secondary" onPress={onClose} />
        </ScrollView>
      </KeyboardAvoid>
    </Modal>
  );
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
  facts: { gap: spacing.m, marginBottom: spacing.xl },
  fact: { flexDirection: 'row', alignItems: 'center' },
  factText: { flex: 1, marginRight: spacing.m },
  factLabel: { fontSize: 17, fontWeight: '600', color: colors.text },
  time: { width: 72, textAlign: 'center', paddingVertical: spacing.s },
  timeUnit: { color: colors.muted, marginLeft: spacing.s },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  handle: { paddingRight: spacing.s, paddingVertical: spacing.m },
  rowBody: { flex: 1 },
  info: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.m,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.xs,
  },
  recognized: { fontSize: 13, color: colors.muted },
  newMark: { color: colors.primary, fontWeight: '600' },
  suggestion: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  // Bündig mit den Textfeldern der Zeilen, die links den Griff haben.
  addLine: { marginLeft: 24 + spacing.s },
  steps: { minHeight: 180 },
  note: { minHeight: 80 },
  footer: {
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    // Nur so hoch wie der Inhalt – ohne das füllt die ScrollView den ganzen Platz bis zur Obergrenze.
    flexGrow: 0,
    maxHeight: '90%',
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  sheetContent: { padding: spacing.xl, gap: spacing.m },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.m,
  },
  candidateName: { flex: 1, fontSize: 16, color: colors.text },
}));
