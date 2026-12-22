import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { normalizeName } from '../../lib/catalog';
import { ALL_LIST_ID, labelsInDefaultOrder } from '../../lib/lists';
import { Input, KeyboardAvoid, Section } from '../../ui/components';
import { colors, spacing } from '../../ui/theme';
import { createLabel, deleteLabel, renameLabel, useIngredients, useLabels, useLists } from '../api';

/** Was das Löschen eines Labels nach sich zieht, für die Rückfrage. */
function consequences(articleCount: number, listCount: number): string {
  const parts: string[] = [];
  if (articleCount > 0) parts.push(`von ${articleCount} ${articleCount === 1 ? 'Artikel' : 'Artikeln'}`);
  if (listCount > 0) parts.push(`aus ${listCount} ${listCount === 1 ? 'Liste' : 'Listen'}`);
  if (parts.length === 0) return 'Kein Artikel trägt das Label, und es steht in keiner Liste.';
  const kept = articleCount > 0 ? ' Die Artikel selbst bleiben erhalten.' : '';
  return `Das Label wird ${parts.join(' und ')} entfernt.${kept}`;
}

/** Labels des Haushalts anlegen, umbenennen und löschen. */
export function LabelsScreen() {
  const { household } = useReadySession();
  const headerHeight = useHeaderHeight();
  const hid = household.id;
  const labels = useLabels(hid);
  const ingredients = useIngredients(hid);
  const lists = useLists(hid);
  const [newName, setNewName] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  /** Nach dem Anlegen zum neuen Label (am Ende) scrollen, sobald es in der Liste steht. */
  const scrollToNew = useRef(false);

  // Labels in der Reihenfolge der Liste „Alle“.
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  // Auch auf Artikel und Listen warten: Löschen räumt nur auf, was hier bekannt ist.
  if (!labels.loaded || !ingredients.loaded || !lists.loaded) return null;

  const articleCount = (labelId: string) =>
    ingredients.data.filter((ingredient) => ingredient.labelIds.includes(labelId)).length;

  function confirmDelete(label: WithId<Label>) {
    // „Alle“ führt ohnehin jedes Label und zählt hier nicht als Liste.
    const listCount = lists.data.filter((list) => list.id !== ALL_LIST_ID && list.labelIds.includes(label.id)).length;
    Alert.alert(`„${label.name}“ löschen?`, consequences(articleCount(label.id), listCount), [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: () => deleteLabel(hid, label.id, ingredients.data, lists.data),
      },
    ]);
  }

  function addLabel() {
    const wanted = newName.trim();
    setNewName('');
    if (!wanted) return;
    // Gibt es das Label schon, entsteht kein zweites.
    if (labels.data.some((label) => normalizeName(label.name) === normalizeName(wanted))) return;
    createLabel(hid, wanted);
    scrollToNew.current = true;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoid offset={headerHeight}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          onContentSizeChange={() => {
            if (!scrollToNew.current) return;
            scrollToNew.current = false;
            scroll.current?.scrollToEnd();
          }}
        >
          <Text style={styles.hint}>
            Labels sind frei: Lege an, was dir beim Sortieren hilft. In welcher Reihenfolge sie beim Einkaufen
            erscheinen, legt jede Liste für sich fest.
          </Text>
          <Pressable style={styles.link} hitSlop={8} accessibilityRole="link" onPress={() => router.push('/lists')}>
            <Text style={styles.linkText}>Zu den Listen</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.primary} />
          </Pressable>

          <Section title="Labels">
            {orderedLabels.length === 0 && (
              <Text style={styles.hint}>Noch keine Labels. Lege unten das erste an, z. B. „Obst & Gemüse“.</Text>
            )}
            {orderedLabels.map((label) => (
              <LabelRow
                // Der Name gehört zum Schlüssel, damit das Feld auch Umbenennungen von anderen Geräten zeigt.
                key={`${label.id}:${label.name}`}
                name={label.name}
                articleCount={articleCount(label.id)}
                onRename={(name) => renameLabel(hid, label.id, name)}
                onShowArticles={() =>
                  router.navigate({ pathname: '/articles', params: { label: label.id, at: String(Date.now()) } })
                }
                onDelete={() => confirmDelete(label)}
              />
            ))}
            <Input
              value={newName}
              onChangeText={setNewName}
              placeholder="Neues Label"
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={addLabel}
            />
          </Section>
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

function LabelRow({
  name,
  articleCount,
  onRename,
  onShowArticles,
  onDelete,
}: {
  name: string;
  articleCount: number;
  onRename: (name: string) => void;
  /** Zum Artikel-Tab, gefiltert auf dieses Label. */
  onShowArticles: () => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(name);

  function commit() {
    const trimmed = text.trim();
    if (trimmed && trimmed !== name) onRename(trimmed);
    else setText(name);
  }

  return (
    <View style={styles.row}>
      <Input
        style={styles.name}
        value={text}
        onChangeText={setText}
        onEndEditing={commit}
        accessibilityLabel={`Name des Labels ${name}`}
      />
      <Text
        style={[styles.count, articleCount > 0 && styles.countLink]}
        accessibilityRole="link"
        accessibilityLabel={`Artikel mit dem Label ${name} zeigen`}
        onPress={articleCount > 0 ? onShowArticles : undefined}
      >
        {articleCount} Artikel
      </Text>
      <Pressable hitSlop={12} accessibilityLabel={`Label ${name} löschen`} onPress={onDelete}>
        <Ionicons name="trash-outline" size={22} color={colors.danger} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  hint: { color: colors.muted },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    marginTop: spacing.s,
    marginBottom: spacing.xl,
  },
  linkText: { color: colors.primary, fontWeight: '600' },
  countLink: { color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  name: { flex: 1 },
  count: { color: colors.muted, minWidth: 72, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
