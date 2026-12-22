import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useLast } from '../../../core/useLast';
import { Button, Centered } from '../../../ui/components';
import { createStyles } from '../../../ui/theme';
import { acceptDraft, discardDraft, usePendingDrafts } from '../api';
import { RecipeForm } from './RecipeForm';

/** Prüf-Bildschirm: Alles, was von außen kommt, wird hier geprüft, bevor es ein Rezept wird. */
export function DraftReviewScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useReadySession();
  const hid = household.id;
  const drafts = usePendingDrafts(hid);
  const ingredients = useIngredients(hid);
  const draft = useLast(drafts.data.find((d) => d.id === id));

  // Erst anzeigen, wenn auch der Katalog da ist – sonst sähen alle Zutaten nach „neu“ aus.
  if (!drafts.loaded || !ingredients.loaded) return null;
  if (!draft) {
    return (
      <Centered>
        <Text style={styles.muted}>Dieser Entwurf wurde bereits gespeichert oder verworfen.</Text>
        <Button title="Zurück" variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }

  return (
    <RecipeForm
      key={draft.id}
      householdId={hid}
      base={draft.recipe}
      catalog={ingredients.data}
      saveTitle="Rezept speichern"
      onSave={(recipe) => {
        const recipeId = acceptDraft(hid, draft.id, recipe);
        router.replace({ pathname: '/recipe/[id]', params: { id: recipeId } });
      }}
      danger={{
        title: 'Entwurf verwerfen',
        question: 'Entwurf verwerfen?',
        detail: 'Das Rezept wird nicht gespeichert.',
        confirm: 'Verwerfen',
        onConfirm: () => {
          discardDraft(hid, draft.id);
          router.back();
        },
      }}
    />
  );
}

const useStyles = createStyles((colors) => ({ muted: { color: colors.muted } }));
