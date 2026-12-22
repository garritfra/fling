import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Sortable, { type SortableGridDragEndParams, type SortableGridRenderItem } from 'react-native-sortables';
import type { Label, List, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { normalizeName } from '../../lib/catalog';
import { useLast } from '../../core/useLast';
import { ALL_LIST_ID, ALL_LIST_NAME, listLabelIds } from '../../lib/lists';
import { Button, Centered, CommitInput, Input, KeyboardAvoid, Section } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { createLabel, deleteList, renameList, setListLabels, useLabels, useLists } from '../api';

export function ListEditScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const lists = useLists(household.id);
  const labels = useLabels(household.id);
  const list = useLast(lists.data.find((l) => l.id === id));

  if (!lists.loaded || !labels.loaded) return null;
  // Das Dokument von "Alle" entsteht erst beim ersten Sortieren – die Liste gibt es trotzdem immer.
  if (id !== ALL_LIST_ID && !list) {
    return (
      <Centered>
        <Text style={styles.muted}>Diese Liste gibt es nicht mehr.</Text>
        <Button title="Zurück" variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return <ListEditor key={id} householdId={household.id} listId={id} list={list} labels={labels.data} />;
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function ListEditor({
  householdId,
  listId,
  list,
  labels,
}: {
  householdId: string;
  listId: string;
  list: WithId<List> | undefined;
  labels: WithId<Label>[];
}) {
  const colors = useColors();
  const styles = useStyles();
  const builtIn = listId === ALL_LIST_ID;
  const storedName = list?.name ?? '';
  const [newLabel, setNewLabel] = useState('');
  const headerHeight = useHeaderHeight();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  const storedIds = useMemo(() => listLabelIds(listId, list, labels), [listId, list, labels]);
  // Nach dem Loslassen gilt die gezogene Reihenfolge, bis Firestore sich meldet. Sonst spränge die
  // Liste für einen Moment zurück. `base` ist der Stand, auf dem gezogen wurde: Sobald die Daten
  // davon abweichen, haben sie wieder das letzte Wort.
  const [dragged, setDragged] = useState<{ ids: string[]; base: string[] } | null>(null);
  const waiting = dragged !== null && sameIds(dragged.base, storedIds);
  if (dragged && !waiting) setDragged(null);
  const labelIds = useMemo(() => (waiting && dragged ? dragged.ids : storedIds), [waiting, dragged, storedIds]);

  const rows = useMemo(() => {
    const byId = new Map(labels.map((label) => [label.id, label]));
    return labelIds.map((id) => byId.get(id)).filter((label): label is WithId<Label> => label !== undefined);
  }, [labelIds, labels]);

  const otherLabels = useMemo(() => {
    const byId = new Map(labels.map((label) => [label.id, label]));
    // Über "Alle" kommen die Labels in ihrer Standard-Reihenfolge.
    return listLabelIds(ALL_LIST_ID, undefined, labels)
      .filter((id) => !labelIds.includes(id))
      .map((id) => byId.get(id))
      .filter((label): label is WithId<Label> => label !== undefined);
  }, [labelIds, labels]);

  const remove = useCallback(
    (labelId: string) => {
      setListLabels(
        householdId,
        listId,
        labelIds.filter((id) => id !== labelId),
      );
    },
    [householdId, listId, labelIds],
  );

  const renderItem = useCallback<SortableGridRenderItem<WithId<Label>>>(
    ({ item }) => (
      <View style={styles.row}>
        {/* Gezogen wird nur hier – der Rest der Zeile bleibt für Scrollen und Tippen frei. */}
        <Sortable.Handle style={styles.handle}>
          <Ionicons name="reorder-three" size={26} color={colors.muted} />
        </Sortable.Handle>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        {!builtIn && (
          <Pressable
            hitSlop={8}
            accessibilityLabel={`${item.name} aus der Liste entfernen`}
            style={styles.rowAction}
            onPress={() => remove(item.id)}
          >
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        )}
      </View>
    ),
    [builtIn, remove, colors, styles],
  );

  function reordered({ fromIndex, toIndex, data }: SortableGridDragEndParams<WithId<Label>>) {
    if (fromIndex === toIndex) return;
    const ids = data.map((label) => label.id);
    setDragged({ ids, base: storedIds });
    setListLabels(householdId, listId, ids);
  }

  /** Legt ein Label an und nimmt es in die Liste auf. Gibt es das Label schon, wird nur aufgenommen. */
  function addNewLabel() {
    const wanted = newLabel.trim();
    setNewLabel('');
    if (!wanted) return;
    const existing = labels.find((label) => normalizeName(label.name) === normalizeName(wanted));
    const labelId = existing?.id ?? createLabel(householdId, wanted);
    // „Alle“ führt jedes Label von selbst.
    if (!builtIn && !labelIds.includes(labelId)) setListLabels(householdId, listId, [...labelIds, labelId]);
  }

  function confirmDelete() {
    Alert.alert(
      'Liste löschen?',
      `„${storedName}“ wird für den ganzen Haushalt gelöscht. Die Einträge der Einkaufsliste bleiben erhalten, nur diese Sicht verschwindet.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () => {
            deleteList(householdId, listId);
            router.back();
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoid offset={headerHeight}>
        <Animated.ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Section title="Name">
            {builtIn ? (
              <>
                <Text style={styles.fixedName}>{ALL_LIST_NAME}</Text>
                <Text style={styles.muted}>
                  Die eingebaute Liste enthält immer alle Labels. Hier legst du ihre Reihenfolge fest.
                </Text>
              </>
            ) : (
              <CommitInput
                value={storedName}
                onCommit={(name) => renameList(householdId, listId, name)}
                returnKeyType="done"
              />
            )}
          </Section>

          <Section title="Reihenfolge">
            {labels.length === 0 ? (
              <Text style={styles.muted}>
                Dein Haushalt hat noch keine Labels.{' '}
                <Text style={styles.link} onPress={() => router.push('/labels')}>
                  Labels verwalten
                </Text>
              </Text>
            ) : rows.length === 0 ? (
              <Text style={styles.muted}>Diese Liste hat noch keine Labels. Füge unten welche hinzu.</Text>
            ) : (
              <>
                <Text style={styles.muted}>Zieh die Labels in die Reihenfolge, in der du durch den Laden gehst.</Text>
                <Sortable.Grid
                  columns={1}
                  data={rows}
                  keyExtractor={labelKey}
                  renderItem={renderItem}
                  rowGap={spacing.s}
                  customHandle
                  dragActivationDelay={0}
                  activeItemScale={1.03}
                  overDrag="none"
                  scrollableRef={scrollRef}
                  onDragEnd={reordered}
                />
              </>
            )}
          </Section>

          <Section title={builtIn ? 'Neues Label' : 'Weitere Labels'}>
            {!builtIn &&
              otherLabels.map((label) => (
                <Pressable
                  key={label.id}
                  accessibilityLabel={`${label.name} zur Liste hinzufügen`}
                  style={[styles.row, styles.otherRow]}
                  onPress={() => setListLabels(householdId, listId, [...labelIds, label.id])}
                >
                  <Text style={styles.rowName} numberOfLines={1}>
                    {label.name}
                  </Text>
                  <View style={styles.rowAction}>
                    <Ionicons name="add" size={24} color={colors.primary} />
                  </View>
                </Pressable>
              ))}
            <Input
              value={newLabel}
              onChangeText={setNewLabel}
              placeholder={builtIn ? 'Neues Label' : 'Neues Label anlegen und aufnehmen'}
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={addNewLabel}
            />
          </Section>

          {!builtIn && <Button title="Liste löschen" variant="danger" onPress={confirmDelete} />}
        </Animated.ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

function labelKey(label: WithId<Label>): string {
  return label.id;
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  muted: { color: colors.muted, lineHeight: 20 },
  link: { color: colors.primary },
  fixedName: { fontSize: 20, fontWeight: '600', color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    minHeight: 48,
  },
  otherRow: { paddingLeft: spacing.m },
  handle: { paddingHorizontal: spacing.m, paddingVertical: spacing.s + 2 },
  rowName: { flex: 1, fontSize: 16, color: colors.text },
  rowAction: { paddingHorizontal: spacing.m, paddingVertical: spacing.s + 2 },
}));
