import { Ionicons } from '@expo/vector-icons';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, WithId } from '../../../../schema';
import { ArticleSheet } from '../../../catalog/ArticleSheet';
import { addAlias, createIngredient } from '../../../catalog/api';
import { normalizeName } from '../../../lib/catalog';
import { formatAmount } from '../../../lib/units';
import { Button, Input, KeyboardAvoid, Section, Stepper } from '../../../ui/components';
import { colors, spacing } from '../../../ui/theme';
import {
  aliasesToLearn,
  buildRecipe,
  initialLines,
  lineFromText,
  newIngredients,
  stepsFromText,
  stepsToText,
  targetForName,
  type EditorBase,
  type EditorLine,
} from '../editor';

/**
 * Das Rezept-Formular: prüft importierte Entwürfe, legt Rezepte von Hand an und bearbeitet
 * gespeicherte. Änderungen bleiben lokal, bis gespeichert wird.
 */
export function RecipeForm({
  householdId,
  base,
  catalog,
  saveTitle,
  onSave,
  secondaryAction,
}: {
  householdId: string;
  base: EditorBase;
  catalog: WithId<Ingredient>[];
  saveTitle: string;
  onSave: (recipe: Omit<Recipe, 'createdAt'>) => void;
  secondaryAction?: { title: string; onPress: () => void };
}) {
  const [name, setName] = useState(base.name);
  const [servings, setServings] = useState(base.ext.servings);
  const [lines, setLines] = useState(() => initialLines(base, catalog));
  const [stepsText, setStepsText] = useState(() => stepsToText(base.recipeInstructions));
  const [newLine, setNewLine] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  /** Artikel, dessen Blatt offen ist. Nie gleichzeitig mit dem Zeilen-Editor. */
  const [openedArticle, setOpenedArticle] = useState<string | null>(null);

  const headerHeight = useHeaderHeight();
  const catalogById = useMemo(() => new Map(catalog.map((i) => [i.id, i])), [catalog]);

  function addIngredient() {
    if (!newLine.trim()) return;
    setLines([...lines, lineFromText(newLine, catalog)]);
    setNewLine('');
  }

  function replaceLine(index: number, line: EditorLine) {
    setLines(lines.map((other, i) => (i === index ? line : other)));
    setEditing(null);
  }

  function save() {
    // Eine noch nicht bestätigte Eingabe im Zutatenfeld gehört dazu.
    const allLines = newLine.trim() ? [...lines, lineFromText(newLine, catalog)] : lines;
    const createdIds = new Map<string, string>();
    for (const ingredientName of newIngredients(allLines)) {
      createdIds.set(normalizeName(ingredientName), createIngredient(householdId, ingredientName));
    }
    // Von Hand getroffene Zuordnungen merken, damit das nächste Rezept von selbst trifft.
    for (const { ingredientId, alias } of aliasesToLearn(allLines, catalog)) addAlias(householdId, ingredientId, alias);
    onSave(buildRecipe(base, { name, servings, lines: allLines, steps: stepsFromText(stepsText) }, createdIds));
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoid offset={headerHeight}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {base.image && <Image source={{ uri: base.image }} style={styles.image} />}
          <View style={styles.body}>
            <Section title="Name">
              <Input value={name} onChangeText={setName} placeholder="z. B. Linsensuppe" multiline />
            </Section>

            <View style={styles.servings}>
              <View style={styles.servingsText}>
                <Text style={styles.servingsLabel}>Portionen</Text>
                {base.recipeYield && <Text style={styles.muted}>Angabe im Rezept: {base.recipeYield}</Text>}
              </View>
              <Stepper value={servings} onChange={setServings} />
            </View>

            <Section title="Zutaten">
              {lines.some((line) => line.target.type === 'new') && (
                <Text style={styles.muted}>
                  „neu“: Diesen Artikel gibt es noch nicht. Er wird beim Speichern angelegt.
                </Text>
              )}
              {lines.map((line, index) => (
                <LineRow
                  key={index}
                  line={line}
                  ingredient={line.target.type === 'existing' ? catalogById.get(line.target.ingredientId) : undefined}
                  onPress={() => setEditing(index)}
                />
              ))}
              <Input
                value={newLine}
                onChangeText={setNewLine}
                placeholder="Zutat hinzufügen, z. B. 200 g Mehl"
                returnKeyType="done"
                submitBehavior="submit"
                onSubmitEditing={addIngredient}
              />
            </Section>

            <Section title="Zubereitung">
              <Input
                style={styles.steps}
                value={stepsText}
                onChangeText={setStepsText}
                placeholder="Ein Schritt pro Absatz"
                multiline
                textAlignVertical="top"
              />
              <Text style={styles.muted}>Jeder Absatz wird im Kochmodus ein eigener Schritt.</Text>
            </Section>

            {secondaryAction && (
              <Button title={secondaryAction.title} variant="danger" onPress={secondaryAction.onPress} />
            )}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Button title={saveTitle} disabled={!name.trim()} onPress={save} />
        </View>
      </KeyboardAvoid>

      {editing !== null && lines[editing] && (
        <LineEditor
          key={editing}
          line={lines[editing]}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSave={(line) => replaceLine(editing, line)}
          onOpenArticle={(line, ingredientId) => {
            // Der Zeilen-Editor schließt, bevor das Artikel-Blatt aufgeht – nie zwei Modals übereinander.
            replaceLine(editing, line);
            setOpenedArticle(ingredientId);
          }}
          onRemove={() => {
            setLines(lines.filter((_, i) => i !== editing));
            setEditing(null);
          }}
        />
      )}

      {openedArticle && (
        <ArticleSheet householdId={householdId} ingredientId={openedArticle} onClose={() => setOpenedArticle(null)} />
      )}
    </SafeAreaView>
  );
}

function targetName(line: EditorLine, ingredient: WithId<Ingredient> | undefined): string {
  return line.target.type === 'new' ? line.target.name : (ingredient?.name ?? '…');
}

function LineRow({
  line,
  ingredient,
  onPress,
}: {
  line: EditorLine;
  ingredient?: WithId<Ingredient>;
  onPress: () => void;
}) {
  const recognized = [
    line.amount !== undefined ? formatAmount(line.amount, line.unit ?? 'stk') : undefined,
    targetName(line, ingredient),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable style={styles.line} onPress={onPress}>
      <View style={styles.lineText}>
        <Text style={styles.raw}>{line.raw}</Text>
        <Text style={styles.recognized}>{recognized}</Text>
      </View>
      {line.target.type === 'new' && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>neu</Text>
        </View>
      )}
    </Pressable>
  );
}

function LineEditor({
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
  onSave: (line: EditorLine) => void;
  /** Übernimmt die Zeile wie „Fertig“ und öffnet danach das Artikel-Blatt. */
  onOpenArticle: (line: EditorLine, ingredientId: string) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(line.raw);
  /** Vom Nutzer geänderter Artikelname; `null` heißt: aus dem Text ableiten. */
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);

  // Solange der Text unverändert ist, gilt die Zeile, wie sie war (z. B. mit Mengen aus dem Import).
  const derived = text.trim() === line.raw ? line : lineFromText(text, catalog);
  const derivedTarget = derived.target;
  const derivedName =
    derivedTarget.type === 'new'
      ? derivedTarget.name
      : (catalog.find((i) => i.id === derivedTarget.ingredientId)?.name ?? '');
  const name = nameOverride ?? derivedName;
  const target = pickedId
    ? ({ type: 'existing', ingredientId: pickedId } as const)
    : nameOverride === null
      ? derivedTarget
      : targetForName(name, catalog);

  const currentId = target.type === 'existing' ? target.ingredientId : undefined;
  const candidates = useMemo(() => {
    const filter = normalizeName(name);
    if (!filter) return [];
    const similar = catalog.filter(
      (i) =>
        i.id !== currentId &&
        [i.nameNormalized, ...i.aliases].some((n) => n.includes(filter) || (n.length >= 4 && filter.includes(n))),
    );
    const current = catalog.find((i) => i.id === currentId);
    return [...(current ? [current] : []), ...similar].slice(0, 5);
  }, [catalog, name, currentId]);

  const valid = text.trim() !== '' && (target.type === 'existing' || target.name !== '');

  function edited(): EditorLine {
    const { amount, unit } = derived;
    return {
      raw: text.trim().replace(/\s+/g, ' '),
      ...(amount !== undefined ? { amount, unit } : {}),
      ...(line.stepIndices ? { stepIndices: line.stepIndices } : {}),
      target,
    };
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoid style={styles.backdrop}>
        <ScrollView
          style={styles.sheet}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
        >
          <Section title="Zeile im Rezept">
            <Input value={text} onChangeText={setText} placeholder="z. B. 200 g Mehl" />
            <Text style={styles.muted}>
              Erkannte Menge:{' '}
              {derived.amount !== undefined ? formatAmount(derived.amount, derived.unit ?? 'stk') : 'keine'}
            </Text>
          </Section>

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
                disabled={!valid}
                onPress={() => onOpenArticle(edited(), target.ingredientId)}
              />
            )}
          </Section>

          <Button title="Fertig" disabled={!valid} onPress={() => onSave(edited())} />
          <Button title="Zeile entfernen" variant="danger" onPress={onRemove} />
          <Button title="Abbrechen" variant="secondary" onPress={onClose} />
        </ScrollView>
      </KeyboardAvoid>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xl },
  image: { width: '100%', height: 180, backgroundColor: colors.border },
  body: { padding: spacing.l },
  muted: { color: colors.muted },
  servings: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  servingsText: { flex: 1, marginRight: spacing.m },
  servingsLabel: { fontSize: 17, fontWeight: '600', color: colors.text },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.m,
  },
  lineText: { flex: 1 },
  raw: { fontSize: 16, color: colors.text },
  recognized: { fontSize: 13, color: colors.muted, marginTop: 2 },
  badge: {
    paddingVertical: 2,
    paddingHorizontal: spacing.s,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  badgeText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  steps: { minHeight: 180 },
  footer: {
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: { maxHeight: '90%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetContent: { padding: spacing.xl, gap: spacing.m },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.m,
  },
  candidateName: { flex: 1, fontSize: 16, color: colors.text },
});
