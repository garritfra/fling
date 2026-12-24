import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Button, Card, Input, Row } from '../../../ui/components';
import { pickFile } from '../../../ui/files';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { ImportError, fetchRecipe, normalizeUrl } from '../importRecipe';
import { recipesFromFile, recipesFromText, type ImportResult } from '../recipeFiles';

/** Browsers do not let one website read the pages of another. */
const readsLinks = Platform.OS !== 'web';

/** One way in for everything: a link, a recipe as text or a file. What it is, the app finds out. */
export function ImportSheet({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (result: ImportResult, url?: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [text, setText] = useState('');
  const [loading, setLoading] = useState<'text' | 'file' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(source: 'text' | 'file', load: () => Promise<void>) {
    setLoading(source);
    setError(null);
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
      if (url) {
        if (!readsLinks) throw new ImportError(t('import.noLinks'));
        const recipe = await fetchRecipe(url);
        onImported({ fromFile: false, recipes: [{ recipe, leftOut: { tags: [], headings: [] } }], unreadable: [] }, url);
        return;
      }
      const recipes = recipesFromText(text);
      if (recipes.length === 0) throw new ImportError(t('import.unknownText'));
      onImported({ fromFile: false, recipes, unreadable: [] });
    });

  const chooseFile = () =>
    run('file', async () => {
      const file = await pickFile();
      if (!file) return;
      const result = recipesFromFile(file.name, file.bytes);
      if (result.recipes.length === 0) {
        throw new ImportError(file.name ? t('import.unknownFile', { name: file.name }) : t('import.unknownUnnamed'));
      }
      onImported(result);
    });

  return (
    <Sheet
      title={t('import.title')}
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
            setError(null);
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
}));
