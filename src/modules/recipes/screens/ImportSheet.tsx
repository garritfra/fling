import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SchemaOrgRecipe } from '../../../../schema';
import { sendFeedback } from '../../../core/feedback';
import { useI18n } from '../../../i18n';
import { Button, Input } from '../../../ui/components';
import { Alert } from '../../../ui/messages';
import { SheetFrame } from '../../../ui/sheets';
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
  /** The page the error is about, if it can be reported. */
  const [failedPage, setFailedPage] = useState<string | null>(null);
  const [reported, setReported] = useState(false);

  async function submit() {
    setFailedPage(null);
    setReported(false);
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
      if (!(e instanceof ImportError) || e.pageLoaded) setFailedPage(normalized);
      setLoading(false);
    }
  }

  function report(page: string) {
    setReported(true);
    sendFeedback({ type: 'import', url: page, error: error ?? '' }).catch((e) => {
      console.warn('Page was not reported', e);
      setReported(false);
      Alert.alert(t('import.notReported'));
    });
  }

  return (
    <SheetFrame onClose={onClose}>
      <View style={styles.content}>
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
        {failedPage &&
          (reported ? (
            <Text style={styles.reported}>{t('import.reported')}</Text>
          ) : (
            <Pressable accessibilityRole="button" style={styles.report} onPress={() => report(failedPage)}>
              <Text style={styles.reportText}>{t('import.report')}</Text>
            </Pressable>
          ))}
        <Button title={t('import.submit')} loading={loading} disabled={!url.trim()} onPress={submit} />
        <Button title={t('common.cancel')} variant="secondary" onPress={onClose} />
      </View>
    </SheetFrame>
  );
}

const useStyles = createStyles((colors) => ({
  content: { padding: spacing.xl, gap: spacing.l },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  text: { color: colors.muted },
  error: { color: colors.danger },
  // As high as the button it replaces, so that nothing moves.
  report: { minHeight: 48, justifyContent: 'center', marginVertical: -spacing.s },
  reportText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  reported: { minHeight: 48, lineHeight: 48, marginVertical: -spacing.s, color: colors.muted },
}));
