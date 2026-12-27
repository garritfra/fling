import Ionicons from '@expo/vector-icons/Ionicons';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Ingredient, WithId } from '../../../../schema';
import { searchItems } from '../../../catalog/search';
import { useI18n } from '../../../i18n';
import { parseIngredientLine } from '../../../lib/parseIngredientLine';
import { formatAmount } from '../../../lib/units';
import { Input } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';

const MAX_SUGGESTIONS = 5;
const ADDED_MS = 6_000;

/**
 * Keeps the text to itself, so that typing does not render the whole list. While typing, it suggests
 * items of the household, also for a typing mistake. Tapping one adds it with the amount and note typed so far.
 * Enter always adds what was typed.
 */
export function AddInput({
  catalog,
  onList,
  onAdd,
}: {
  catalog: WithId<Ingredient>[];
  /** The amounts of the items that are already on the list. */
  onList?: ReadonlyMap<string, string>;
  /** Returns what to say about it, or `false` if there is nothing to add. */
  onAdd: (text: string, picked?: WithId<Ingredient>) => string | false;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [text, setText] = useState('');
  const { name, amount, unit, note: typedNote } = useMemo(() => parseIngredientLine(text), [text]);
  // The input reacts first, the suggestions follow.
  const wanted = useDeferredValue(name);
  const { found, resembling } = useMemo(() => searchItems(wanted, catalog), [wanted, catalog]);
  const suggestions = found.length > 0 ? found.slice(0, MAX_SUGGESTIONS) : resembling;

  /** What was added last. `at` starts the time again for the same text. */
  const [added, setAdded] = useState<{ text: string; at: number } | null>(null);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), ADDED_MS);
    return () => clearTimeout(timer);
  }, [added]);

  function submit(picked?: WithId<Ingredient>) {
    const message = onAdd(text, picked);
    if (message === false) return;
    setText('');
    setAdded({ text: message, at: Date.now() });
  }

  function noteOnList(id: string): string | undefined {
    const amounts = onList?.get(id);
    if (amounts === undefined) return undefined;
    return amounts ? t('recipeShopping.onListAmount', { amount: amounts }) : t('recipeShopping.onList');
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
          {found.length === 0 && <Text style={styles.didYouMean}>{t('items.didYouMean')}</Text>}
          {suggestions.map((ingredient) => {
            const note = noteOnList(ingredient.id);
            return (
              <Pressable
                key={ingredient.id}
                style={styles.suggestion}
                accessibilityRole="button"
                accessibilityLabel={[t('shopping.addSuggestion', { name: ingredient.name }), note].filter(Boolean).join(', ')}
                onPress={() => submit(ingredient)}
              >
                <Ionicons name="add" size={20} color={colors.primary} />
                <View style={styles.suggestionText}>
                  <Text style={styles.suggestionName} numberOfLines={1}>
                    {ingredient.name}
                  </Text>
                  {typedNote && (
                    <Text style={styles.note} numberOfLines={1}>
                      {typedNote}
                    </Text>
                  )}
                  {note && <Text style={styles.note}>{note}</Text>}
                </View>
                {amount !== undefined && (
                  <Text style={styles.amount}>{formatAmount(amount, unit ?? 'stk', language)}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
      {/* Always there, so that the list below does not move when the text comes and goes. */}
      <View style={styles.added} accessibilityLiveRegion="polite">
        {!text && added && (
          <Text style={styles.note} numberOfLines={1}>
            {added.text}
          </Text>
        )}
      </View>
    </>
  );
}

const useStyles = createStyles((colors) => ({
  input: { fontSize: 17 },
  suggestions: { marginTop: spacing.xs, backgroundColor: colors.surface, borderRadius: 10 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  suggestionText: { flex: 1 },
  suggestionName: { fontSize: 17, color: colors.text },
  didYouMean: { fontSize: 13, fontWeight: '600', color: colors.muted, paddingHorizontal: spacing.m, paddingTop: spacing.m },
  note: { fontSize: 13, color: colors.muted },
  added: { height: 24, justifyContent: 'flex-end', paddingHorizontal: spacing.m },
  amount: { fontSize: 15, color: colors.muted, marginLeft: spacing.s },
}));
