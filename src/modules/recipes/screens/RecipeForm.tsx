import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ingredient, Recipe, WithId } from '../../../../schema';
import { createIngredient, updateIngredient } from '../../../catalog/api';
import { normalizeName } from '../../../lib/catalog';
import { formatAmount } from '../../../lib/units';
import { CategoryPicker } from '../../../ui/CategoryPicker';
import { Button, Input, Section, Stepper } from '../../../ui/components';
import { colors, spacing } from '../../../ui/theme';
import {
  addLine,
  buildRecipe,
  initialLines,
  lineFromText,
  newIngredients,
  stepsFromText,
  stepsToText,
  targetForName,
  updateLine,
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

  const catalogById = useMemo(() => new Map(catalog.map((i) => [i.id, i])), [catalog]);

  function addIngredient() {
    if (!newLine.trim()) return;
    setLines(addLine(lines, lineFromText(newLine, catalog)));
    setNewLine('');
  }

  function isPantryStaple(line: EditorLine): boolean {
    return line.target.type === 'new'
      ? line.target.pantryStaple
      : (catalogById.get(line.target.ingredientId)?.pantryStaple ?? false);
  }

  function togglePantryStaple(index: number) {
    const line = lines[index];
    const next = !isPantryStaple(line);
    // Vorrat ist eine Eigenschaft der Zutat, nicht des Rezepts – bei vorhandenen Zutaten gilt es sofort überall.
    if (line.target.type === 'existing') updateIngredient(householdId, line.target.ingredientId, { pantryStaple: next });
    else setLines(updateLine(lines, index, { ...line, target: { ...line.target, pantryStaple: next } }));
  }

  function save() {
    // Eine noch nicht bestätigte Eingabe im Zutatenfeld gehört dazu.
    const allLines = newLine.trim() ? addLine(lines, lineFromText(newLine, catalog)) : lines;
    const createdIds = new Map<string, string>();
    for (const ingredient of newIngredients(allLines)) {
      createdIds.set(
        normalizeName(ingredient.name),
        createIngredient(householdId, ingredient.name, ingredient.category, ingredient.pantryStaple),
      );
    }
    onSave(buildRecipe(base, { name, servings, lines: allLines, steps: stepsFromText(stepsText) }, createdIds));
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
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
            {lines.length > 0 && (
              <Text style={styles.muted}>
                „Vorrat“ ist, was ihr immer da habt. Das kommt nicht automatisch auf die Einkaufsliste.
              </Text>
            )}
            {lines.map((line, index) => (
              <LineRow
                key={index}
                line={line}
                ingredient={line.target.type === 'existing' ? catalogById.get(line.target.ingredientId) : undefined}
                pantryStaple={isPantryStaple(line)}
                onPress={() => setEditing(index)}
                onTogglePantryStaple={() => togglePantryStaple(index)}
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

      {editing !== null && lines[editing] && (
        <LineEditor
          key={editing}
          line={lines[editing]}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSave={(line) => {
            setLines(updateLine(lines, editing, line));
            setEditing(null);
          }}
          onRemove={() => {
            setLines(lines.filter((_, i) => i !== editing));
            setEditing(null);
          }}
        />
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
  pantryStaple,
  onPress,
  onTogglePantryStaple,
}: {
  line: EditorLine;
  ingredient?: WithId<Ingredient>;
  pantryStaple: boolean;
  onPress: () => void;
  onTogglePantryStaple: () => void;
}) {
  const recognized = [
    line.amount !== undefined ? formatAmount(line.amount, line.unit ?? 'stk') : undefined,
    targetName(line, ingredient) + (line.target.type === 'new' ? ' (neu)' : ''),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.line}>
      <Pressable style={styles.lineText} onPress={onPress}>
        <Text style={styles.raw}>{line.raw}</Text>
        <Text style={styles.recognized}>{recognized}</Text>
      </Pressable>
      <Pressable
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityState={{ checked: pantryStaple }}
        accessibilityLabel="Vorrat"
        onPress={onTogglePantryStaple}
        style={[styles.pantry, pantryStaple && styles.pantryActive]}
      >
        <Ionicons name="home-outline" size={14} color={pantryStaple ? colors.primaryText : colors.muted} />
        <Text style={[styles.pantryText, pantryStaple && styles.pantryTextActive]}>Vorrat</Text>
      </Pressable>
    </View>
  );
}

function LineEditor({
  line,
  catalog,
  onClose,
  onSave,
  onRemove,
}: {
  line: EditorLine;
  catalog: WithId<Ingredient>[];
  onClose: () => void;
  onSave: (line: EditorLine) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(line.raw);
  /** Vom Nutzer geänderter Zutatenname; `null` heißt: aus dem Text ableiten. */
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);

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
    : nameOverride === null && category === null
      ? derivedTarget
      : targetForName(name, catalog, derivedTarget, category ?? undefined);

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

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
          <Section title="Zeile im Rezept">
            <Input value={text} onChangeText={setText} placeholder="z. B. 200 g Mehl" />
            <Text style={styles.muted}>
              Erkannte Menge:{' '}
              {derived.amount !== undefined ? formatAmount(derived.amount, derived.unit ?? 'stk') : 'keine'}
            </Text>
          </Section>

          <Section title="Zutat im Katalog">
            <Input
              value={name}
              onChangeText={(value) => {
                setNameOverride(value);
                setPickedId(null);
              }}
              placeholder="Name der Zutat"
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
                <View style={styles.lineText}>
                  <Text style={styles.candidateName}>{candidate.name}</Text>
                  <Text style={styles.muted}>{candidate.category}</Text>
                </View>
                {candidate.id === currentId && <Ionicons name="checkmark" size={20} color={colors.primary} />}
              </Pressable>
            ))}
          </Section>

          {target.type === 'new' && target.name !== '' && (
            <Section title={`„${target.name}“ wird neu angelegt in`}>
              <CategoryPicker value={target.category} onChange={setCategory} />
            </Section>
          )}

          <Button
            title="Fertig"
            disabled={!valid}
            onPress={() => {
              const { amount, unit } = derived;
              onSave({
                raw: text.trim().replace(/\s+/g, ' '),
                ...(amount !== undefined ? { amount, unit } : {}),
                ...(line.stepIndices ? { stepIndices: line.stepIndices } : {}),
                target,
              });
            }}
          />
          <Button title="Zeile entfernen" variant="danger" onPress={onRemove} />
          <Button title="Abbrechen" variant="secondary" onPress={onClose} />
        </ScrollView>
      </View>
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
  pantry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.s + 2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pantryActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pantryText: { fontSize: 13, color: colors.muted },
  pantryTextActive: { color: colors.primaryText, fontWeight: '600' },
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
  candidateName: { fontSize: 16, color: colors.text },
});
