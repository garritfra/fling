import { useMemo } from 'react';
import { Pressable, Text } from 'react-native';
import type { Ingredient, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { similarIngredients } from '../../../lib/catalog';
import { createStyles, spacing } from '../../../ui/theme';
import { isObvious, recognizedText, type EditorLine } from '../editor';

/** Below an ingredient line: what was recognized, unless that only repeats the line, and a similar item. */
export function IngredientInfo({
  line,
  catalog,
  active,
  onAssign,
  onPick,
}: {
  line: EditorLine;
  catalog: WithId<Ingredient>[];
  /** The line is being edited: always shows what was recognized. */
  active: boolean;
  onAssign: () => void;
  onPick: (ingredientId: string) => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { target } = line;
  const itemName =
    target.type === 'new' ? target.name : (catalog.find((i) => i.id === target.ingredientId)?.name ?? '');
  // Only a suggestion: it is not assigned until the user taps it.
  const suggestion = useMemo(
    () => (target.type === 'new' && target.name ? similarIngredients(target.name, catalog)[0] : undefined),
    [target, catalog],
  );
  return (
    <>
      {(active || !isObvious(line, itemName, language)) && (
        <Pressable
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel={t('form.changeItem', { line: line.raw })}
          onPress={onAssign}
        >
          <Text style={styles.recognized}>
            {recognizedText(line, itemName, language)}
            {target.type === 'new' && ` · ${t('form.new')}`}
          </Text>
        </Pressable>
      )}
      {suggestion && (
        <Pressable
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel={t('form.assignItem', { line: line.raw, name: suggestion.name })}
          onPress={() => onPick(suggestion.id)}
        >
          <Text style={styles.suggestion}>{t('form.suggestion', { name: suggestion.name })}</Text>
        </Pressable>
      )}
    </>
  );
}

const useStyles = createStyles((colors) => ({
  // Reaches into the space below the text of the line.
  button: { minHeight: 40, marginTop: -spacing.s, paddingBottom: spacing.xs, justifyContent: 'center' },
  recognized: { fontSize: 15, color: colors.muted },
  suggestion: { fontSize: 15, fontWeight: '600', color: colors.primary },
}));
