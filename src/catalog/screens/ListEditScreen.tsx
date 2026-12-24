import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Sortable, { type SortableGridDragEndParams, type SortableGridRenderItem } from 'react-native-sortables';
import type { Label, List, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useI18n } from '../../i18n';
import { normalizeName } from '../../lib/catalog';
import { useLast } from '../../core/useLast';
import { ALL_LIST_ID, listLabelIds, movedId } from '../../lib/lists';
import { offerUndo } from '../../lib/undo';
import { Button, Centered, CommitInput, Input, KeyboardAvoid, Section } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { createLabel, deleteLists, renameList, setListLabels, useLabels, useLists } from '../api';

export function ListEditScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const lists = useLists(household.id);
  const labels = useLabels(household.id);
  const list = useLast(lists.data.find((l) => l.id === id));

  if (!lists.loaded || !labels.loaded) return null;
  // The document of "All" is only created on first sorting, but the list always exists.
  if (id !== ALL_LIST_ID && !list) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('lists.gone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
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
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const builtIn = listId === ALL_LIST_ID;
  const storedName = list?.name ?? '';
  const [newLabel, setNewLabel] = useState('');
  const headerHeight = useHeaderHeight();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  const storedIds = useMemo(() => listLabelIds(listId, list, labels), [listId, list, labels]);
  // After dropping, the dragged order applies until Firestore responds. Otherwise the list would
  // jump back for a moment. `base` is the state the drag started from: as soon as the data differs
  // from it, the data has the last word again.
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
    // "All" provides the labels in their default order.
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

  const reorder = useCallback(
    (ids: string[]) => {
      setDragged({ ids, base: storedIds });
      setListLabels(householdId, listId, ids);
    },
    [householdId, listId, storedIds],
  );

  const renderItem = useCallback<SortableGridRenderItem<WithId<Label>>>(
    ({ item }) => (
      <View style={styles.row}>
        {/* Dragging only works here, the rest of the row stays free for scrolling and tapping. */}
        <Sortable.Handle style={styles.handle}>
          {/* Screen readers cannot drag, they move the label step by step. */}
          <View
            accessible
            accessibilityLabel={t('lists.move', { name: item.name })}
            accessibilityActions={[
              { name: 'up', label: t('common.moveUp') },
              { name: 'down', label: t('common.moveDown') },
            ]}
            onAccessibilityAction={({ nativeEvent }) =>
              reorder(movedId(labelIds, item.id, nativeEvent.actionName === 'up' ? -1 : 1))
            }
          >
            <Ionicons name="reorder-three" size={26} color={colors.muted} />
          </View>
        </Sortable.Handle>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        {!builtIn && (
          <Pressable
            hitSlop={8}
            accessibilityLabel={t('lists.removeLabel', { name: item.name })}
            style={styles.rowAction}
            onPress={() => remove(item.id)}
          >
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        )}
      </View>
    ),
    [builtIn, remove, reorder, labelIds, t, colors, styles],
  );

  function reordered({ fromIndex, toIndex, data }: SortableGridDragEndParams<WithId<Label>>) {
    if (fromIndex === toIndex) return;
    reorder(data.map((label) => label.id));
  }

  /** Creates a label and adds it to the list. An existing label is only added. */
  function addNewLabel() {
    const wanted = newLabel.trim();
    setNewLabel('');
    if (!wanted) return;
    const existing = labels.find((label) => normalizeName(label.name) === normalizeName(wanted));
    const labelId = existing?.id ?? createLabel(householdId, wanted);
    // "All" contains every label anyway.
    if (!builtIn && !labelIds.includes(labelId)) setListLabels(householdId, listId, [...labelIds, labelId]);
  }

  function deleteThis() {
    if (!list) return;
    const undo = deleteLists(householdId, [list]);
    router.back();
    offerUndo(t('undo.deleted', { name: list.name }), undo);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoid offset={headerHeight}>
        <Animated.ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Section title={t('common.name')}>
            {builtIn ? (
              <>
                <Text style={styles.fixedName}>{t('list.all')}</Text>
                <Text style={styles.muted}>
                  {t('lists.builtInText')}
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

          <Section title={t('lists.order')}>
            {labels.length === 0 ? (
              <Text style={styles.muted}>
                {t('lists.householdEmpty')}{' '}
                <Text style={styles.link} onPress={() => router.push('/labels')}>
                  {t('labels.manage')}
                </Text>
              </Text>
            ) : rows.length === 0 ? (
              <Text style={styles.muted}>{t('lists.empty')}</Text>
            ) : (
              <>
                <Text style={styles.muted}>{t('lists.dragHint')}</Text>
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

          <Section title={builtIn ? t('labels.new') : t('lists.moreLabels')}>
            {!builtIn &&
              otherLabels.map((label) => (
                <Pressable
                  key={label.id}
                  accessibilityLabel={t('lists.addLabel', { name: label.name })}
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
              placeholder={builtIn ? t('labels.new') : t('lists.newLabelPlaceholder')}
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={addNewLabel}
            />
          </Section>

          {!builtIn && <Button title={t('lists.delete')} variant="danger" onPress={deleteThis} />}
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
