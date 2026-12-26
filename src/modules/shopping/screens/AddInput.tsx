import Ionicons from '@expo/vector-icons/Ionicons';
import { useDeferredValue, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Ingredient, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { suggestIngredients } from '../../../lib/catalog';
import { parseIngredientLine } from '../../../lib/parseIngredientLine';
import { formatAmount } from '../../../lib/units';
import { Input } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';

/**
 * Keeps the text to itself, so that typing does not render the whole list. While typing, it suggests
 * items of the household. Tapping one adds it with the amount typed so far.
 */
export function AddInput({
  catalog,
  onAdd,
}: {
  catalog: WithId<Ingredient>[];
  onAdd: (text: string, picked?: WithId<Ingredient>) => boolean;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [text, setText] = useState('');
  const { name, amount, unit } = useMemo(() => parseIngredientLine(text), [text]);
  // The input reacts first, the suggestions follow.
  const wanted = useDeferredValue(name);
  const suggestions = useMemo(() => suggestIngredients(wanted, catalog), [wanted, catalog]);

  function submit(picked?: WithId<Ingredient>) {
    if (onAdd(text, picked)) setText('');
  }

  return (
    <>
      <Input
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder={t('shopping.placeholder')}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => submit()}
      />
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((ingredient) => (
            <Pressable
              key={ingredient.id}
              style={styles.suggestion}
              accessibilityRole="button"
              accessibilityLabel={t('shopping.addSuggestion', { name: ingredient.name })}
              onPress={() => submit(ingredient)}
            >
              <Ionicons name="add" size={20} color={colors.primary} />
              <Text style={styles.suggestionName} numberOfLines={1}>
                {ingredient.name}
              </Text>
              {amount !== undefined && (
                <Text style={styles.amount}>{formatAmount(amount, unit ?? 'stk', language)}</Text>
              )}
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}

const useStyles = createStyles((colors) => ({
  input: { fontSize: 17 },
  suggestions: { marginTop: spacing.xs, backgroundColor: colors.surface, borderRadius: 16 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  suggestionName: { flex: 1, fontSize: 17, color: colors.text },
  amount: { fontSize: 15, color: colors.muted, marginLeft: spacing.s },
}));
