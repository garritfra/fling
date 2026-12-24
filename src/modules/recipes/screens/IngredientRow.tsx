import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useCallback, useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Sortable from 'react-native-sortables';
import type { Ingredient, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { formatAmount } from '../../../lib/units';
import { Input, type InputRef } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { editedLine, similarIngredients, type EditorLine } from '../editor';

/**
 * An ingredient line in the form. `line` is the state when the field was last left, `text` is what
 * the field contains right now. `editedLine` decides what becomes of it.
 */
export interface Row {
  key: string;
  text: string;
  line: EditorLine;
}

/** An ingredient line: the text field and, in small text below, what was recognized. */
export const IngredientRow = memo(function IngredientRow({
  row,
  catalog,
  register,
  onChangeText,
  onBlur,
  onSubmit,
  onAssign,
  onPick,
  onRemove,
}: {
  row: Row;
  catalog: WithId<Ingredient>[];
  register: (key: string, input: InputRef | null) => void;
  onChangeText: (key: string, text: string) => void;
  onBlur: (key: string) => void;
  onSubmit: (key: string, empty: boolean) => void;
  onAssign: (key: string) => void;
  onPick: (key: string, ingredientId: string) => void;
  onRemove: (key: string) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { key, text } = row;
  const line = useMemo(() => editedLine(row.line, row.text, catalog), [row, catalog]);
  const { target } = line;
  const ref = useCallback((input: InputRef | null) => register(key, input), [register, key]);

  const articleName =
    target.type === 'new' ? target.name : (catalog.find((i) => i.id === target.ingredientId)?.name ?? '');
  // Only a suggestion: it is not assigned until the user taps it.
  const suggestion = useMemo(
    () => (target.type === 'new' && target.name ? similarIngredients(target.name, catalog)[0] : undefined),
    [target, catalog],
  );
  const recognized = [
    line.amount !== undefined ? formatAmount(line.amount, line.unit ?? 'stk', language) : undefined,
    articleName,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.row}>
      {/* Dragging only works on the handle, the text field stays free for typing. */}
      <Sortable.Handle style={styles.handle}>
        <Ionicons name="reorder-three" size={24} color={colors.muted} />
      </Sortable.Handle>
      <View style={styles.rowBody}>
        <Input
          ref={ref}
          value={text}
          onChangeText={(value) => onChangeText(key, value)}
          onBlur={() => onBlur(key)}
          placeholder={t('form.ingredientPlaceholder')}
          multiline
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => onSubmit(key, text.trim() === '')}
        />
        {text.trim() !== '' && (
          <View style={styles.info}>
            <Pressable
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('form.changeItem', { line: line.raw })}
              onPress={() => onAssign(key)}
            >
              <Text style={styles.recognized}>
                {recognized}
                {target.type === 'new' && <Text style={styles.newMark}>{recognized ? ' · ' : ''}{t('form.new')}</Text>}
              </Text>
            </Pressable>
            {suggestion && (
              <Pressable
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('form.assignItem', { line: line.raw, name: suggestion.name })}
                onPress={() => onPick(key, suggestion.id)}
              >
                <Text style={styles.suggestion}>{t('form.suggestion', { name: suggestion.name })}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
      <Pressable
        style={styles.removeLine}
        accessibilityRole="button"
        accessibilityLabel={t('form.removeLineOf', { line: line.raw })}
        onPress={() => onRemove(key)}
      >
        <Ionicons name="close" size={20} color={colors.muted} />
      </Pressable>
    </View>
  );
});

const useStyles = createStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  handle: { paddingRight: spacing.s, paddingVertical: spacing.m },
  rowBody: { flex: 1 },
  removeLine: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.m },
  info: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.m,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.xs,
  },
  recognized: { fontSize: 13, color: colors.muted },
  newMark: { color: colors.primary, fontWeight: '600' },
  suggestion: { fontSize: 13, color: colors.primary, fontWeight: '600' },
}));
