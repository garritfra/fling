import { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import type { SchemaOrgRecipe } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Button, Input, KeyboardAvoid } from '../../../ui/components';
import { createStyles, spacing } from '../../../ui/theme';
import { ImportError, fetchRecipe, normalizeUrl } from '../importRecipe';

/** Fetches a recipe from a recipe page. The secondary way to create one, reached from the empty form. */
export function ImportSheet({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (recipe: SchemaOrgRecipe, url: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError(t('import.invalidUrl'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      onImported(await fetchRecipe(normalized), normalized);
    } catch (e) {
      setError(e instanceof ImportError ? e.message : t('import.failed'));
      setLoading(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoid style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{t('import.title')}</Text>
          <Text style={styles.text}>{t('import.text')}</Text>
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
          <Button title={t('import.submit')} loading={loading} disabled={!url.trim()} onPress={submit} />
          <Button title={t('common.cancel')} variant="secondary" onPress={onClose} />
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
