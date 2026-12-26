import type { Recipe, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { confirm } from '../../../ui/confirm';
import { deleteRecipes } from '../api';

/** Asks and deletes the recipe. `leave` closes the screens that show it. */
export function useDeleteRecipe(householdId: string) {
  const { t } = useI18n();
  return (recipe: WithId<Recipe>, leave: () => void) =>
    confirm({
      title: t('recipe.deleteTitle'),
      text: t('recipe.deleteText', { name: recipe.name }),
      action: t('common.delete'),
      onConfirm: () => {
        const undo = deleteRecipes(householdId, [recipe]);
        leave();
        offerUndo(t('undo.deleted', { name: recipe.name }), undo);
      },
    });
}
