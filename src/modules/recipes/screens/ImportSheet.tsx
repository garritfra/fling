import { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import type { SchemaOrgRecipe } from '../../../../schema';
import { Button, Input, KeyboardAvoid } from '../../../ui/components';
import { createStyles, spacing } from '../../../ui/theme';
import { ImportError, fetchRecipe, normalizeUrl } from '../importRecipe';

/** Rezept von einer Rezeptseite holen. Der Nebenweg zum Anlegen – erreichbar aus dem leeren Formular. */
export function ImportSheet({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (recipe: SchemaOrgRecipe, url: string) => void;
}) {
  const styles = useStyles();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError('Das ist keine gültige Adresse.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      onImported(await fetchRecipe(normalized), normalized);
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'Der Import ist fehlgeschlagen.');
      setLoading(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoid style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Aus Link importieren</Text>
          <Text style={styles.text}>
            Füge den Link zu einer Rezeptseite ein, z. B. von Chefkoch. Du prüfst das Rezept, bevor es gespeichert wird.
          </Text>
          <Input
            value={url}
            onChangeText={setUrl}
            placeholder="https://…"
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            editable={!loading}
            onSubmitEditing={submit}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Button title="Importieren" loading={loading} disabled={!url.trim()} onPress={submit} />
          <Button title="Abbrechen" variant="secondary" onPress={onClose} />
        </View>
      </KeyboardAvoid>
    </Modal>
  );
}

const useStyles = createStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    backgroundColor: colors.sheet,
    padding: spacing.xl,
    gap: spacing.l,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  text: { color: colors.muted },
  error: { color: colors.danger },
}));
