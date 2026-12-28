import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import type { ChecklistItem } from '../../../../schema';
import { useReadySession, useSession } from '../../../core/session';
import { useToday } from '../../../core/useToday';
import { useI18n } from '../../../i18n';
import { Card, Row, Section } from '../../../ui/components';
import { NamePage, SheetFrame, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useShoppingItems } from '../../shopping/api';
import { createChecklist, useChecklistItems, useChecklists } from '../api';
import { isDue, openCounts, sortLists } from '../entries';
import { useSharedLists } from '../shareApi';
import { enumerate, guestsOf, isShared, type SharedList } from '../sharing';
import { openList } from './openList';

/**
 * All lists, to switch between them, and the way to a new one. `null` stands for the shopping list. Guests without an
 * account only have those that are shared with them.
 */
export function ListsSheet({ currentId, onClose }: { currentId: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { status, user, household, households } = useSession();
  const [creating, setCreating] = useState(false);
  const back = creating ? () => setCreating(false) : undefined;

  // Of other households of the user, they are not shared lists but simply theirs.
  const shared = useSharedLists(user?.uid).data.filter((list) => !households.some((h) => h.id === list.share.householdId));
  const open = (id: string | null) => {
    onClose();
    openList(id, currentId);
  };

  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {creating && household ? (
        <NamePage
          title={t('lists.new')}
          value=""
          onSave={(name) => openList(createChecklist(household.id, name), currentId)}
          onBack={back}
          onClose={onClose}
        />
      ) : (
        <SheetPage title={t('lists.title')} onClose={onClose}>
          <View style={styles.cards}>
            {status === 'ready' && <HouseholdLists currentId={currentId} onOpen={open} onCreate={() => setCreating(true)} />}
            {shared.length > 0 && (
              <Section title={t('shareList.sharedWithYou')}>
                <Card>
                  {sortLists(shared).map((list) => (
                    <SharedListRow key={list.id} list={list} current={list.id === currentId} onPress={() => open(list.id)} />
                  ))}
                </Card>
              </Section>
            )}
          </View>
        </SheetPage>
      )}
    </SheetFrame>
  );
}

/** `choosing`: to pick another list than the current one, which is left out, e.g. to move entries there. */
export function HouseholdLists({
  currentId,
  choosing = false,
  disabled,
  onOpen,
  onCreate,
}: {
  currentId: string | null;
  choosing?: boolean;
  disabled?: boolean;
  onOpen: (id: string | null, name: string) => void;
  onCreate: () => void;
}) {
  const { t } = useI18n();
  const { household } = useReadySession();
  const all = useChecklists(household.id).data;
  const lists = choosing ? all.filter((list) => list.id !== currentId) : all;
  const row = { role: choosing ? 'button' : 'radio', disabled } as const;
  const shoppingItems = useShoppingItems(household.id);
  const items = useChecklistItems(household.id);

  // As many as the shopping list has rows: entries for the same item are shown as one.
  const toBuy = useMemo(
    () => new Set(shoppingItems.data.filter((item) => !item.checkedAt).map((item) => item.ingredientId)).size,
    [shoppingItems.data],
  );
  const openText = useOpenText(items.data);

  return (
    <>
      {!(choosing && currentId === null) && (
        <Card>
          <ListRow
            {...row}
            name={t('shopping.title')}
            detail={t('lists.open', { count: toBuy })}
            icon="cart-outline"
            current={currentId === null}
            onPress={() => onOpen(null, t('shopping.title'))}
          />
        </Card>
      )}
      {lists.length > 0 && (
        <Card>
          {sortLists(lists).map((list) => {
            const open = openText(list.id);
            const guests = isShared(list) ? guestsOf(list.share).map((guest) => guest.name) : [];
            const detail = !isShared(list)
              ? open
              : guests.length > 0
                ? t('shareList.openWith', { open, names: enumerate(guests, t('common.and')) })
                : t('shareList.openLink', { open });
            return (
              <ListRow
                {...row}
                key={list.id}
                name={list.name}
                detail={detail}
                icon={isShared(list) ? 'people-outline' : 'list-outline'}
                current={list.id === currentId}
                onPress={() => onOpen(list.id, list.name)}
              />
            );
          })}
        </Card>
      )}
      <Card>
        <Row title={t('lists.new')} icon="add" tone="accent" chevron disabled={disabled} onPress={onCreate} />
      </Card>
    </>
  );
}

/** Says how many entries of a list are open, and how many of them are due. */
function useOpenText(items: ChecklistItem[]): (listId: string) => string {
  const { t } = useI18n();
  const today = useToday();
  const counts = useMemo(() => openCounts(items), [items]);
  const due = useMemo(() => openCounts(items.filter((item) => isDue(item, today))), [items, today]);
  return (listId) => {
    const open = t('lists.open', { count: counts.get(listId) ?? 0 });
    const count = due.get(listId);
    return count ? t('due.open', { open, count }) : open;
  };
}

/** Loads the entries of the list itself, because they are in a household the user does not belong to. */
function SharedListRow({ list, current, onPress }: { list: SharedList; current: boolean; onPress: () => void }) {
  const { t } = useI18n();
  const items = useChecklistItems(list.share.householdId, list.id);
  const open = useOpenText(items.data)(list.id);
  // Whoever shared it may have left the household.
  const name = list.share.members[list.share.sharedBy] ?? Object.values(list.share.members)[0];
  return (
    <ListRow
      name={list.name}
      detail={name ? t('shareList.openFrom', { open, name }) : open}
      icon="people-outline"
      current={current}
      onPress={onPress}
    />
  );
}

function ListRow({
  name,
  detail,
  icon,
  current,
  role = 'radio',
  disabled,
  onPress,
}: {
  name: string;
  detail: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  current: boolean;
  /** `button` if the tap does something with the list instead of switching to it. */
  role?: 'radio' | 'button';
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Row
      title={name}
      detail={detail}
      icon={icon}
      trailing={current ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
      accessibilityRole={role}
      checked={role === 'radio' ? current : undefined}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

const useStyles = createStyles(() => ({ cards: { gap: spacing.m } }));
