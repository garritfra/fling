import { useCallback, useMemo, useState } from 'react';
import { SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Checklist, ChecklistItem, WithId } from '../../../../schema';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useReadySession } from '../../../core/session';
import { useHandler } from '../../../core/useHandler';
import { useI18n } from '../../../i18n';
import { offerUndo, offerUndoTogether } from '../../../lib/undo';
import { Input } from '../../../ui/components';
import { Inert, SelectionActions, useHiddenTabBar, useSelection } from '../../../ui/selection';
import { MenuPage, MoreButton, NamePage, SheetFrame } from '../../../ui/sheets';
import { shareText } from '../../../ui/share';
import { createStyles, spacing } from '../../../ui/theme';
import { CheckRow, RowsAction, RowsHeader } from '../../shopping/screens/CheckRow';
import { ListHeader } from '../../shopping/screens/ListHeader';
import { useUnread } from '../../shopping/useUnread';
import {
  addChecklistItem,
  deleteChecklist,
  deleteChecklistItems,
  renameChecklist,
  setItemsChecked,
  useChecklistItems,
} from '../api';
import { entryText, splitEntries } from '../entries';
import { EntrySheet } from './EntrySheet';

type Entry = WithId<ChecklistItem>;

/** A list that is not for shopping. Looks and works like the shopping list, but its entries are only text. */
export function ChecklistScreen({ checklist, onSwitchList }: { checklist: WithId<Checklist>; onSwitchList: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { user, household, me } = useReadySession();
  const hid = household.id;
  const items = useChecklistItems(hid);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

  const { open, done } = useMemo(() => splitEntries(items.data, checklist.id), [items.data, checklist.id]);
  const entries = useMemo(() => [...open, ...done], [open, done]);
  const ids = useMemo(() => entries.map((entry) => entry.id), [entries]);
  const shownIds = useMemo(() => new Set(ids), [ids]);
  const unread = useUnread(
    `fling:seen:${user.uid}:${hid}:${checklist.id}`,
    entries,
    items.loaded && !items.fromCache,
    shownIds,
    me.id,
  );
  const unreadIds = useMemo(() => new Set(unread.map((entry) => entry.id)), [unread]);

  const selection = useSelection(items.loaded ? shownIds : undefined);
  useHiddenTabBar(selection.active);
  const opened = entries.find((entry) => entry.id === openedId);

  const sections = useMemo(
    () => [
      ...(open.length > 0 ? [{ key: 'open', data: open }] : []),
      ...(done.length > 0 ? [{ key: 'done', data: done }] : []),
    ],
    [open, done],
  );
  const extraData = useMemo(() => ({ selected: selection.ids, unreadIds }), [selection.ids, unreadIds]);

  // Keep their identity when the entries change, otherwise every row would render again.
  const check = useHandler((id: string, checked: boolean) => {
    const targets = entries.filter((entry) => entry.id === id);
    setItemsChecked(hid, targets, checked, me.id);
    offerUndoTogether(
      `${checklist.id}:${checked}`,
      (count) => t(checked ? 'lists.checked' : 'lists.unchecked', { count }),
      () => setItemsChecked(hid, targets, !checked, me.id),
    );
  });
  const openEntry = useCallback((id: string) => setOpenedId(id), []);

  /** For several entries at once, so it can be undone. */
  function checkAll(targets: Entry[], checked: boolean) {
    setItemsChecked(hid, targets, checked, me.id);
    offerUndo(t(checked ? 'lists.checked' : 'lists.unchecked', { count: targets.length }), () =>
      setItemsChecked(hid, targets, !checked, me.id),
    );
  }

  function remove(targets: Entry[]) {
    offerUndo(t('lists.removed', { count: targets.length }), deleteChecklistItems(hid, targets));
  }

  const selected = entries.filter((entry) => selection.ids?.includes(entry.id));
  const allDone = selected.length > 0 && selected.every((entry) => entry.checkedAt);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ListHeader
        title={checklist.name}
        selection={selection}
        visible={ids}
        canSelect={entries.length > 0}
        onSwitchList={onSwitchList}
        action={
          <View style={styles.more}>
            <MoreButton label={t('common.more', { name: checklist.name })} onPress={() => setMenu(true)} />
          </View>
        }
      />

      <Inert when={selection.active} style={styles.inputRow}>
        <AddEntry onAdd={(text) => addChecklistItem(hid, checklist.id, text, me.id)} />
      </Inert>

      <SectionList
        sections={sections}
        extraData={extraData}
        keyExtractor={(entry) => entry.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={items.loaded ? <Text style={styles.empty}>{t('shopping.empty')}</Text> : undefined}
        ListFooterComponent={items.loaded && !selection.active ? <FeedbackLink /> : undefined}
        renderSectionHeader={({ section }) =>
          section.key === 'done' ? (
            <RowsHeader title={t('shopping.done')}>
              {!selection.active && (
                <>
                  <RowsAction title={t('lists.putBack')} onPress={() => checkAll(done, false)} />
                  <RowsAction title={t('shopping.clearDone')} onPress={() => remove(done)} />
                </>
              )}
            </RowsHeader>
          ) : null
        }
        renderItem={({ item: entry }) => (
          <CheckRow
            id={entry.id}
            selectionKey={entry.id}
            name={entry.text}
            done={!!entry.checkedAt}
            unread={unreadIds.has(entry.id)}
            onCheck={check}
            onOpen={openEntry}
            selected={selection.ids?.includes(entry.id)}
            onToggle={selection.toggle}
            onStartSelection={selection.start}
          />
        )}
      />

      {selection.active && (
        <SelectionActions
          actions={[
            {
              title: allDone ? t('shopping.uncheck') : t('shopping.check'),
              icon: allDone ? 'arrow-undo-outline' : 'checkmark-circle-outline',
              disabled: selected.length === 0,
              onPress: () => {
                selection.stop();
                checkAll(selected.filter((entry) => !entry.checkedAt === !allDone), !allDone);
              },
            },
            {
              title: t('shopping.send'),
              icon: 'share-social-outline',
              disabled: selected.length === 0,
              onPress: () => {
                void shareText(selected.map((entry) => entry.text).join('\n'));
                selection.stop();
              },
            },
            {
              title: t('common.remove'),
              icon: 'trash-outline',
              danger: true,
              disabled: selected.length === 0,
              onPress: () => {
                selection.stop();
                remove(selected);
              },
            },
          ]}
        />
      )}

      {opened && (
        <EntrySheet
          householdId={hid}
          entry={opened}
          onCheck={() => check(opened.id, !opened.checkedAt)}
          onRemove={() => remove([opened])}
          onClose={() => setOpenedId(null)}
        />
      )}
      {menu && (
        <ChecklistMenu
          name={checklist.name}
          onRename={(name) => renameChecklist(hid, checklist.id, name)}
          onDelete={() => offerUndo(t('undo.deleted', { name: checklist.name }), deleteChecklist(hid, checklist, entries))}
          onClose={() => setMenu(false)}
        />
      )}
    </SafeAreaView>
  );
}

/** Keeps the text to itself, so that typing does not render the whole list. */
function AddEntry({ onAdd }: { onAdd: (text: string) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const [text, setText] = useState('');
  return (
    <Input
      style={styles.input}
      value={text}
      onChangeText={setText}
      placeholder={t('lists.addEntry')}
      returnKeyType="done"
      submitBehavior="submit"
      onSubmitEditing={() => {
        const entry = entryText(text);
        if (!entry) return;
        onAdd(entry);
        setText('');
      }}
    />
  );
}

/** Rename and delete the list. */
function ChecklistMenu({
  name,
  onRename,
  onDelete,
  onClose,
}: {
  name: string;
  onRename: (name: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const back = renaming ? () => setRenaming(false) : undefined;
  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {renaming ? (
        <NamePage title={t('lists.rename')} value={name} onSave={onRename} onBack={back} onClose={onClose} />
      ) : (
        <MenuPage
          title={name}
          onClose={onClose}
          actions={[
            { title: t('common.rename'), icon: 'pencil-outline', chevron: true, staysOpen: true, onPress: () => setRenaming(true) },
            { title: t('lists.delete'), detail: t('lists.deleteDetail'), icon: 'trash-outline', danger: true, onPress: onDelete },
          ]}
        />
      )}
    </SheetFrame>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  // The icon lines up with the edge of the rows.
  more: { marginRight: -spacing.l },
  inputRow: { padding: spacing.l },
  input: { fontSize: 17 },
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
}));
