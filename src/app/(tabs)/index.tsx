import { useReadySession } from '../../core/session';
import { useRecipes } from '../../modules/recipes/api';
import { ShoppingListScreen } from '../../modules/shopping/screens/ShoppingListScreen';

export default function ShoppingRoute() {
  return (
    <>
      <PreloadRecipes />
      <ShoppingListScreen />
    </>
  );
}

/** For the item sheet, so that it can name the recipes right away. The shopping list itself does not know them. */
function PreloadRecipes() {
  useRecipes(useReadySession().household.id);
  return null;
}
