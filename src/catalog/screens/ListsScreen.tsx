import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { List, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useI18n } from '../../i18n';
import { ALL_LIST_ID, customLists, listLabelIds, movedId } from '../../lib/lists';
import { offerUndo } from '../../lib/undo';
import { Input, KeyboardAvoid } from '../../ui/components';
import { Inert, SelectButton, SelectionActions, SelectionHeader, SelectionMark, useSelection } from '../../ui/selection';
import { MenuPage, MoreButton, NamePage, SheetFrame } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { createList, deleteLists, renameList, setListOrder, useLabels, useLists } from '../api';

export function ListsScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { household } = useReadySession();
  const headerHeight = useHeaderHeight();
  const hid = household.id;
  const lists = useLists(hid);
  const labels = useLabels(hid);
  const [newName, setNewName] = useState('');
  const [menuFor, setMenuFor] = useState<WithId<List> | null>(null);
  const own = useMemo(() => customLists(lists.data), [lists.data]);
  const ownIds = useMemo(() => own.map((list) => list.id), [own]);
  const existing = useMemo(() => (lists.loaded ? new Set(ownIds) : undefined), [lists.loaded, ownIds]);
  const selection = useSelection(existing);

  if (!lists.loaded || !labels.loaded) return null;

  const labelNames = new Map(labels.data.map((label) => [label.id, label.name]));

  function open(id: string) {
    router.push({ pathname: '/shops/[id]', params: { id } });
  }

  // Lists only filter and sort, no entries are lost with them. Undo is enough.
  function remove(targets: WithId<List>[]) {
    const undo = deleteLists(hid, targets);
    selection.stop();
    offerUndo(
      targets.length === 1 ? t('undo.deleted', { name: targets[0].name }) : t('shops.deleted', { count: targets.length }),
      undo,
    );
  }

  function move(list: WithId<List>, by: -1 | 1) {
    setListOrder(hid, movedId(ownIds, list.id, by));
  }

  function create() {
    const name = newName.trim();
    if (!name) return;
    setNewName('');
    // The id is known immediately, so the editor can open right away.
    open(createList(hid, name));
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {own.length > 0 && (
        <View style={styles.toolbar}>
          {selection.active ? (
            <SelectionHeader selection={selection} visible={ownIds} />
          ) : (
            <SelectButton onPress={() => selection.start()} />
          )}
        </View>
      )}
      <KeyboardAvoid offset={headerHeight}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            {t('shops.intro')}
          </Text>

          <View style={styles.rows}>
            <Inert when={selection.active}>
              <ListRow name={t('list.all')} detail={t('shops.builtIn')} onPress={() => open(ALL_LIST_ID)} />
            </Inert>
            {own.map((list) => {
              const names = listLabelIds(list.id, list, labels.data).map((id) => labelNames.get(id) ?? '');
              return (
                <ListRow
                  key={list.id}
                  name={list.name}
                  detail={names.length > 0 ? names.join(' → ') : t('shops.noLabels')}
                  selected={selection.active ? selection.ids?.includes(list.id) : undefined}
                  onPress={() => (selection.active ? selection.toggle(list.id) : open(list.id))}
                  onLongPress={() => (selection.active ? selection.toggle(list.id) : selection.start(list.id))}
                  onMore={() => setMenuFor(list)}
                />
              );
            })}
          </View>

          {!selection.active && (
            <>
              <Input
                value={newName}
                onChangeText={setNewName}
                placeholder={t('shops.newPlaceholder')}
                returnKeyType="done"
                onSubmitEditing={create}
              />

              <Text style={styles.link} onPress={() => router.push('/labels')}>
                {t('labels.manage')}
              </Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoid>
      {selection.active && (
        <SelectionActions
          inset={false}
          actions={[
            {
              title: t('common.delete'),
              icon: 'trash-outline',
              danger: true,
              disabled: selection.ids?.length === 0,
              onPress: () => remove(own.filter((list) => selection.ids?.includes(list.id))),
            },
          ]}
        />
      )}
      {menuFor && (
        <ListMenu
          list={menuFor}
          first={ownIds[0] === menuFor.id}
          last={ownIds.at(-1) === menuFor.id}
          onRename={(name) => renameList(hid, menuFor.id, name)}
          onMove={(by) => move(menuFor, by)}
          onDelete={() => remove([menuFor])}
          onClose={() => setMenuFor(null)}
        />
      )}
    </SafeAreaView>
  );
}

/** Rename, move and delete a list. */
function ListMenu({
  list,
  first,
  last,
  onRename,
  onMove,
  onDelete,
  onClose,
}: {
  list: WithId<List>;
  first: boolean;
  last: boolean;
  onRename: (name: string) => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const back = renaming ? () => setRenaming(false) : undefined;
  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {renaming ? (
        <NamePage title={t('shops.rename')} value={list.name} onSave={onRename} onBack={back} onClose={onClose} />
      ) : (
        <MenuPage
          title={list.name}
          onClose={onClose}
          actions={[
            { title: t('common.rename'), icon: 'pencil-outline', chevron: true, staysOpen: true, onPress: () => setRenaming(true) },
            // Moving by several places without opening the menu again.
            { title: t('common.moveUp'), icon: 'arrow-up', disabled: first, staysOpen: true, onPress: () => onMove(-1) },
            { title: t('common.moveDown'), icon: 'arrow-down', disabled: last, staysOpen: true, onPress: () => onMove(1) },
            { title: t('common.delete'), detail: t('shops.deleteDetail'), icon: 'trash-outline', danger: true, onPress: onDelete },
          ]}
        />
      )}
    </SheetFrame>
  );
}

function ListRow({
  name,
  detail,
  selected,
  onPress,
  onLongPress,
  onMore,
}: {
  name: string;
  detail: string;
  /** `undefined` while nothing is being selected. */
  selected?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Missing for the built-in list, which can neither be renamed nor deleted. */
  onMore?: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const selecting = selected !== undefined;
  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        onPress={onPress}
        onLongPress={onLongPress}
      >
        {selecting && <SelectionMark selected={selected} />}
        <View style={styles.rowText}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.detail} numberOfLines={2}>
            {detail}
          </Text>
        </View>
        {!onMore && <Ionicons name="chevron-forward" size={20} color={colors.muted} />}
      </Pressable>
      {onMore && !selecting && <MoreButton label={t('common.more', { name })} onPress={onMore} />}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  intro: { color: colors.muted, lineHeight: 20, marginBottom: spacing.l },
  rows: { gap: spacing.xs, marginBottom: spacing.l },
  toolbar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: spacing.l },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 16 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.m, padding: spacing.m },
  pressed: { opacity: 0.6 },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  link: { color: colors.primary, textAlign: 'center', marginTop: spacing.xl },
}));
