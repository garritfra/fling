import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { sendFeedback } from '../../../core/feedback';
import { linkHosts } from '../../../core/webOrigin';
import { useI18n } from '../../../i18n';
import { linkFromUrl, screenPath } from '../../../lib/links';
import { Button, Card, Input, Row } from '../../../ui/components';
import { notify } from '../../../ui/confirm';
import { pickFile } from '../../../ui/files';
import { Sheet, afterClosing } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { ImportError, fetchRecipe, normalizeUrl } from '../importRecipe';
import { importableText, recipesFromFile, recipesFromText, type ImportResult } from '../recipeFiles';

/** Browsers do not let one website read the pages of another. */
const readsLinks = Platform.OS !== 'web';

/** One way in for everything: a link, a recipe as text or a file. What it is, the app finds out. */
export function ImportSheet({
  initialText = '',
  onClose,
  onImported,
}: {
  /** From another app. It is read right away. */
  initialText?: string;
  onClose: () => void;
  onImported: (result: ImportResult, url?: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [given] = useState(() => importableText(initialText));
  const [text, setText] = useState(given);
  const [loading, setLoading] = useState<'text' | 'file' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The page the error is about, if it can be reported. */
  const [failedPage, setFailedPage] = useState<string | null>(null);
  const [reported, setReported] = useState(false);

  /** Whoever closes the sheet while something is loading no longer wants it. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const deliver: typeof onImported = (result, url) => {
    if (open.current) onImported(result, url);
  };

  function clearError() {
    setError(null);
    setFailedPage(null);
    setReported(false);
  }

  async function run(source: 'text' | 'file', load: () => Promise<void>) {
    setLoading(source);
    clearError();
    try {
      await load();
    } catch (e) {
      setError(e instanceof ImportError ? e.message : t('import.failed'));
    }
    setLoading(null);
  }

  const submit = () =>
    run('text', async () => {
      const url = normalizeUrl(text);
      const link = url && linkFromUrl(url, linkHosts);
      if (link) {
        onClose();
        afterClosing(() => router.push(screenPath(link)));
        return;
      }
      if (url) {
        if (!readsLinks) throw new ImportError(t('import.noLinks'));
        const recipe = await fetchRecipe(url).catch((e) => {
          if (!(e instanceof ImportError) || e.pageLoaded) setFailedPage(url);
          throw e;
        });
        deliver({ fromFile: false, recipes: [{ recipe, leftOut: { tags: [], headings: [] } }], unreadable: [] }, url);
        return;
      }
      const recipes = recipesFromText(text);
      if (recipes.length === 0) throw new ImportError(t('import.unknownText'));
      deliver({ fromFile: false, recipes, unreadable: [] });
    });

  // Whoever shares something with Pudding has already decided to import it.
  const started = useRef(false);
  useEffect(() => {
    if (!initialText || started.current) return;
    started.current = true;
    void submit();
  });

  const chooseFile = () =>
    run('file', async () => {
      const file = await pickFile();
      if (!file) return;
      const result = recipesFromFile(file.name, file.bytes);
      if (result.recipes.length === 0) {
        throw new ImportError(file.name ? t('import.unknownFile', { name: file.name }) : t('import.unknownUnnamed'));
      }
      deliver(result);
    });

  function report(page: string) {
    setReported(true);
    sendFeedback({ type: 'import', url: page, error: error ?? '' }).catch((e) => {
      console.warn('Page was not reported', e);
      setReported(false);
      notify(t('import.notReported'));
    });
  }

  return (
    <Sheet
      title={t('import.title')}
      unsaved={text.trim() !== '' && text !== given}
      onClose={onClose}
      footer={<Button title={t('import.submit')} loading={loading === 'text'} disabled={!text.trim()} onPress={submit} />}
    >
      <View style={styles.content}>
        <Text style={styles.text}>{t(readsLinks ? 'import.text' : 'import.textWeb')}</Text>
        <Input
          style={styles.input}
          value={text}
          onChangeText={(value) => {
            setText(value);
            clearError();
          }}
          placeholder={t(readsLinks ? 'import.placeholder' : 'import.placeholderWeb')}
          accessibilityLabel={t('import.title')}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          textAlignVertical="top"
          editable={!loading}
        />
        {error && (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        )}
        {failedPage &&
          (reported ? (
            <Text style={styles.reported}>{t('import.reported')}</Text>
          ) : (
            <Pressable accessibilityRole="button" style={styles.report} onPress={() => report(failedPage)}>
              <Text style={styles.reportText}>{t('import.report')}</Text>
            </Pressable>
          ))}
        <Card>
          <Row
            title={t('import.chooseFile')}
            detail={t('import.chooseFileDetail')}
            icon="document-outline"
            chevron
            loading={loading === 'file'}
            onPress={chooseFile}
          />
        </Card>
      </View>
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.l },
  text: { color: colors.muted },
  input: { height: 132 },
  error: { color: colors.danger },
  // As high as the button it replaces, so that nothing moves.
  report: { minHeight: 48, justifyContent: 'center', marginVertical: -spacing.s },
  reportText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  reported: { minHeight: 48, lineHeight: 48, marginVertical: -spacing.s, color: colors.muted },
}));
