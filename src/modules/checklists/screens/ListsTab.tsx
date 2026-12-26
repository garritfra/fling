import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useReadySession } from '../../../core/session';
import { ShoppingListScreen } from '../../shopping/screens/ShoppingListScreen';
import { useChecklists } from '../api';
import { ChecklistScreen } from './ChecklistScreen';
import { ListsSheet } from './ListsSheet';

/**
 * The shopping list and the household's other lists. The app always starts with the shopping list, so that nobody
 * stands in the shop in front of their to-dos.
 */
export function ListsTab() {
  const { household } = useReadySession();
  const checklists = useChecklists(household.id);
  // Whoever leads here with a new `at` wants to see the shopping list, e.g. a notification.
  const { at } = useLocalSearchParams<{ at?: string }>();
  const [opened, setOpened] = useState<{ id: string | null; at?: string }>({ id: null });
  const [choosing, setChoosing] = useState(false);

  const lists = useMemo(
    () => [...checklists.data].sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.id.localeCompare(b.id)),
    [checklists.data],
  );
  // Deleted, or of another household: back to the shopping list. "Undo" opens a deleted list again.
  const current = opened.at === at ? lists.find((list) => list.id === opened.id) : undefined;
  const choose = () => setChoosing(true);

  return (
    <>
      {current ? (
        <ChecklistScreen key={current.id} checklist={current} onSwitchList={choose} />
      ) : (
        <ShoppingListScreen onSwitchList={choose} />
      )}
      {choosing && (
        <ListsSheet
          lists={lists}
          currentId={current?.id ?? null}
          onOpen={(id) => setOpened({ id, at })}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  );
}
