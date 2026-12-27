import { useState } from 'react';
import { useReadySession } from '../../../core/session';
import { ShoppingListScreen } from '../../shopping/screens/ShoppingListScreen';
import { useChecklists } from '../api';
import { useMemberNames } from '../shareApi';
import { ListsSheet } from './ListsSheet';

/**
 * The shopping list, with the way to the other lists. The app always starts here, so that nobody stands in the shop in
 * front of their to-dos.
 */
export function ShoppingTab() {
  const { household } = useReadySession();
  const [choosing, setChoosing] = useState(false);
  useMemberNames(useChecklists(household.id).data);
  return (
    <>
      <ShoppingListScreen onSwitchList={() => setChoosing(true)} />
      {choosing && <ListsSheet currentId={null} onClose={() => setChoosing(false)} />}
    </>
  );
}
