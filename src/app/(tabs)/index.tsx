import { useReadySession } from '../../core/session';
import { useChecklistItems } from '../../modules/checklists/api';
import { ListsTab } from '../../modules/checklists/screens/ListsTab';
import { useRecipes } from '../../modules/recipes/api';

export default function ListsRoute() {
  return (
    <>
      <Preload />
      <ListsTab />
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
