import { useMemo, useState } from 'react';
import { useReadySession } from '../../../core/session';
import { useToday } from '../../../core/useToday';
import { ShoppingListScreen } from '../../shopping/screens/ShoppingListScreen';
import { useChecklistItems, useChecklists } from '../api';
import { isDue } from '../entries';
import { useMemberNames } from '../shareApi';
import { ListsSheet } from './ListsSheet';

/**
 * The shopping list, with the way to the other lists. The app always starts here, so that nobody stands in the shop in
 * front of their to-dos. The header says if something is due there.
 */
export function ShoppingTab() {
  const { household } = useReadySession();
  const [choosing, setChoosing] = useState(false);
  const lists = useChecklists(household.id).data;
  useMemberNames(lists);
  const items = useChecklistItems(household.id).data;
  const today = useToday();
  const dueCount = useMemo(() => items.filter((item) => isDue(item, today)).length, [items, today]);
  return (
    <>
      <ShoppingListScreen dueElsewhere={dueCount} onSwitchList={() => setChoosing(true)} />
      {choosing && <ListsSheet currentId={null} onClose={() => setChoosing(false)} />}
    </>
  );
}
