import { useCallback, useMemo, useState } from 'react';
import { SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Checklist, ChecklistItem, WithId } from '../../../../schema';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useHandler } from '../../../core/useHandler';
import { useI18n } from '../../../i18n';
import type { Translate } from '../../../i18n/core';
import { withNote } from '../../../lib/note';
import { offerUndo, offerUndoTogether } from '../../../lib/undo';
import { Input } from '../../../ui/components';
import { useDocumentTitle } from '../../../ui/documentTitle';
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
import { enumerate, guestsOf, isShared, shortName, type SharedList } from '../sharing';
import { AccountFooter } from './AccountFooter';
import { EntrySheet } from './EntrySheet';
import { MoveSheet } from './MoveSheet';
import { openList } from './openList';
import { SharePage } from './SharePage';
import { UsersSheet } from './UsersSheet';

type Entry = WithId<ChecklistItem>;

/** Who is looking at a list. */
export interface Viewer {
  uid: string;
  /** Of the list, which guests do not belong to. */
  householdId: string;
  /** Who they are in the entries. */
  personId: string;
  /** Belongs to the household and may change everything. Guests only change their own entries. */
  member: boolean;
  /** Without one, a guest only gave a name. */
  account: boolean;
  /** Everyone in the entries, by id. */
  names: Map<string, string>;
}

/** A list that is not for shopping. Looks and works like the shopping list, but its entries are only text and a note. */
export function ChecklistScreen({
  checklist,
  viewer,
  onSwitchList,
}: {
  checklist: WithId<Checklist>;
  viewer: Viewer;
  onSwitchList?: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { householdId: hid, personId, member, names } = viewer;
  const items = useChecklistItems(hid, member ? undefined : checklist.id);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<'actions' | 'share' | null>(null);
  const [users, setUsers] = useState(false);
  useDocumentTitle(checklist.name);

  const { open, done } = useMemo(() => splitEntries(items.data, checklist.id), [items.data, checklist.id]);
  const entries = useMemo(() => [...open, ...done], [open, done]);
  const ids = useMemo(() => entries.map((entry) => entry.id), [entries]);
  const shownIds = useMemo(() => new Set(ids), [ids]);
  const unread = useUnread(
    `fling:seen:${viewer.uid}:${hid}:${checklist.id}`,
    entries,
    items.loaded && !items.fromCache,
    shownIds,
    personId,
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
    setItemsChecked(hid, targets, checked, personId);
    offerUndoTogether(
      `${checklist.id}:${checked}`,
      (count) => t(checked ? 'lists.checked' : 'lists.unchecked', { count }),
      () => setItemsChecked(hid, targets, !checked, personId),
    );
  });
  const openEntry = useCallback((id: string) => setOpenedId(id), []);

  /** For several entries at once, so it can be undone. */
  function checkAll(targets: Entry[], checked: boolean) {
    setItemsChecked(hid, targets, checked, personId);
    offerUndo(t(checked ? 'lists.checked' : 'lists.unchecked', { count: targets.length }), () =>
      setItemsChecked(hid, targets, !checked, personId),
    );
  }

  function remove(targets: Entry[]) {
    offerUndo(t('lists.removed', { count: targets.length }), deleteChecklistItems(hid, targets));
  }

  /** Who added an entry or checked it off, on a shared list. Nothing for one's own. */
  const shared = isShared(checklist) ? checklist : undefined;
  function nameIn(entry: Entry): string {
    const id = entry.checkedAt ? entry.checkedBy : entry.createdBy;
    return shared && id && id !== personId ? shortName(names.get(id) ?? '') : '';
  }
  const mayChange = (entry: Entry) => member || entry.createdBy === personId;

  const selected = entries.filter((entry) => selection.ids?.includes(entry.id));

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ListHeader
        title={checklist.name}
        selection={selection}
        visible={ids}
        canSelect={entries.length > 0}
        onSwitchList={onSwitchList}
        sharing={
          shared && {
            text: sharingText(shared, viewer, t),
            onPress: () => (member ? setMenu('share') : setUsers(true)),
          }
        }
        action={
          member && (
            <View style={styles.more}>
              <MoreButton label={t('common.more', { name: checklist.name })} onPress={() => setMenu('actions')} />
            </View>
          )
        }
      />

      <Inert when={selection.active} style={styles.inputRow}>
        <AddEntry onAdd={(text) => addChecklistItem(hid, checklist.id, text, personId)} />
      </Inert>

      <SectionList
        sections={sections}
        extraData={extraData}
        keyExtractor={(entry) => entry.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={items.loaded ? <Text style={styles.empty}>{t('shopping.empty')}</Text> : undefined}
        ListFooterComponent={items.loaded && !selection.active && viewer.account ? <FeedbackLink /> : undefined}
        renderSectionHeader={({ section }) =>
          section.key === 'done' ? (
            <RowsHeader title={t('shopping.done')}>
              {!selection.active && (
                <>
                  <RowsAction title={t('lists.putBack')} onPress={() => checkAll(done, false)} />
                  {member && <RowsAction title={t('shopping.clearDone')} onPress={() => remove(done)} />}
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
            amount={nameIn(entry)}
            note={entry.note}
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
        <EntryActions
          checklist={checklist}
          selected={selected}
          mayMove={member}
          mayRemove={selected.every(mayChange)}
          onStop={selection.stop}
          onCheck={checkAll}
          onRemove={remove}
        />
      )}

      {opened && (
        <EntrySheet
          householdId={hid}
          entry={opened}
          checklist={checklist}
          mayMove={member}
          author={names.get(opened.createdBy)}
          mayChange={mayChange(opened)}
          onCheck={() => check(opened.id, !opened.checkedAt)}
          onRemove={() => remove([opened])}
          onClose={() => setOpenedId(null)}
        />
      )}
      {menu && (
        <ChecklistMenu
          checklist={checklist}
          start={menu}
          onRename={(name) => renameChecklist(hid, checklist.id, name)}
          onDelete={() => {
            openList(null, checklist.id);
            offerUndo(t('undo.deleted', { name: checklist.name }), deleteChecklist(hid, checklist, entries));
          }}
          onClose={() => setMenu(null)}
        />
      )}
      {users && shared && <UsersSheet list={shared} viewer={viewer} onClose={() => setUsers(false)} />}
      {!viewer.account && !selection.active && <AccountFooter />}
    </SafeAreaView>
  );
}

/** What can be done with the selected entries. */
function EntryActions({
  checklist,
  selected,
  mayMove,
  mayRemove,
  onStop,
  onCheck,
  onRemove,
}: {
  checklist: WithId<Checklist>;
  selected: Entry[];
  /** Guests have no other lists here. */
  mayMove: boolean;
  mayRemove: boolean;
  onStop: () => void;
  onCheck: (entries: Entry[], checked: boolean) => void;
  onRemove: (entries: Entry[]) => void;
}) {
  const { t } = useI18n();
  const [moving, setMoving] = useState(false);
  const none = selected.length === 0;
  const allDone = !none && selected.every((entry) => entry.checkedAt);
  return (
    <>
      <SelectionActions
        actions={[
          {
            title: allDone ? t('shopping.uncheck') : t('shopping.check'),
            icon: allDone ? 'arrow-undo-outline' : 'checkmark-circle-outline',
            disabled: none,
            onPress: () => {
              onStop();
              onCheck(selected.filter((entry) => !entry.checkedAt === !allDone), !allDone);
            },
          },
          ...(mayMove
            ? [
                {
                  title: t('move.action'),
                  icon: 'arrow-forward-circle-outline' as const,
                  disabled: none,
                  onPress: () => setMoving(true),
                },
              ]
            : []),
          {
            title: t('shopping.send'),
            icon: 'share-social-outline',
            disabled: none,
            onPress: () => {
              void shareText(selected.map((entry) => withNote(entry.text, entry.note)).join('\n'));
              onStop();
            },
          },
          {
            title: t('common.remove'),
            icon: 'trash-outline',
            danger: true,
            disabled: none || !mayRemove,
            onPress: () => {
              onStop();
              onRemove(selected);
            },
          },
        ]}
      />
      {moving && (
        <MoveSheet
          source={{ type: 'checklist', checklist, entries: selected }}
          onMoved={onStop}
          onClose={() => setMoving(false)}
        />
      )}
    </>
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

/** Who else uses the list, from the point of view of the user. */
function sharingText(list: SharedList, { member, personId }: Viewer, t: Translate): string {
  const guests = guestsOf(list.share);
  if (!member) {
    const others = guests.filter((guest) => guest.id !== personId).map((guest) => guest.name);
    return t('shareList.usedBy', { names: enumerate([...Object.values(list.share.members), ...others], t('common.and')) });
  }
  if (guests.length === 0) return t('shareList.byLink');
  return t('shareList.with', { names: enumerate(guests.map((guest) => guest.name), t('common.and')) });
}

/** Share, rename and delete the list. Only for the household. `start`: the name of the header leads to sharing directly. */
function ChecklistMenu({
  checklist,
  start,
  onRename,
  onDelete,
  onClose,
}: {
  checklist: WithId<Checklist>;
  start: 'actions' | 'share';
  onRename: (name: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { name } = checklist;
  const [step, setStep] = useState<'actions' | 'share' | 'rename'>(start);
  const back = step === start ? undefined : () => setStep('actions');
  const guests = isShared(checklist) ? guestsOf(checklist.share).map((guest) => guest.name) : [];
  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {step === 'rename' ? (
        <NamePage title={t('lists.rename')} value={name} onSave={onRename} onBack={back} onClose={onClose} />
      ) : step === 'share' ? (
        <SharePage checklist={checklist} onBack={back} onClose={onClose} />
      ) : (
        <MenuPage
          title={name}
          onClose={onClose}
          actions={[
            {
              title: t('shareList.action'),
              detail: t('shareList.actionDetail'),
              icon: 'person-add-outline',
              chevron: true,
              staysOpen: true,
              onPress: () => setStep('share'),
            },
            { title: t('common.rename'), icon: 'pencil-outline', chevron: true, staysOpen: true, onPress: () => setStep('rename') },
            {
              title: t('lists.delete'),
              detail:
                guests.length > 0
                  ? t('shareList.deleteDetail', { names: enumerate(guests, t('common.and')) })
                  : t('lists.deleteDetail'),
              icon: 'trash-outline',
              danger: true,
              onPress: onDelete,
            },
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
