import { useReadySession, useSession } from '../../../core/session';
import { useChecklistItems } from '../../../modules/checklists/api';
import { GuestStart } from '../../../modules/checklists/screens/GuestStart';
import { ShoppingTab } from '../../../modules/checklists/screens/ShoppingTab';
import { useRecipes } from '../../../modules/recipes/api';

export default function ShoppingRoute() {
  if (useSession().status === 'guest') return <GuestStart />;
  return (
    <>
      <Preload />
      <ShoppingTab />
    </>
  );
}

/** What is only needed once something is opened, so that it is there right away: recipes for the item sheet, other lists. */
function Preload() {
  const { household } = useReadySession();
  useRecipes(household.id);
  useChecklistItems(household.id);
  return null;
}
