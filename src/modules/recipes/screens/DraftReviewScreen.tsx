import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Centered } from '../../../ui/components';
import { confirm } from '../../../ui/confirm';
import { createStyles } from '../../../ui/theme';
import { acceptDraft, discardDrafts, usePendingDrafts } from '../api';
import { RecipeForm } from './RecipeForm';

/** Review screen: everything that comes from outside is reviewed here before it becomes a recipe. */
export function DraftReviewScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const hid = household.id;
  const drafts = usePendingDrafts(hid);
  const ingredients = useIngredients(hid);
  const draft = useLast(drafts.data.find((d) => d.id === id));

  // Only show once the catalog has loaded too, otherwise all ingredients would look "new".
  if (!drafts.loaded || !ingredients.loaded) return null;
  if (!draft) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('draft.gone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }

  return (
    <RecipeForm
      key={draft.id}
      householdId={hid}
      base={draft.recipe}
      catalog={ingredients.data}
      leftOut={draft.leftOut}
      onSave={(recipe) => {
        const recipeId = acceptDraft(hid, draft.id, recipe);
        router.replace({ pathname: '/recipe/[id]', params: { id: recipeId } });
      }}
      danger={{
        title: t('draft.discard'),
        onPress: (leave) =>
          confirm({
            title: t('draft.discardTitle'),
            text: t('draft.discardText'),
            action: t('common.discard'),
            onConfirm: () => {
              const undo = discardDrafts(hid, [draft.id]);
              leave(() => router.back());
              offerUndo(t('draft.discarded', { name: draft.recipe.name }), undo);
            },
          }),
      }}
    />
  );
}

const useStyles = createStyles((colors) => ({ muted: { color: colors.muted } }));
