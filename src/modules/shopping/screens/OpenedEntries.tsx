import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import type { Recipe, ShoppingItem, ShoppingSource, Unit, WithId } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { parseAmount } from '../../../lib/parseIngredientLine';
import { formatAmount } from '../../../lib/units';
import { Card, CommitInput, Section as FormSection } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { setShoppingItemAmount, setShoppingItemNote } from '../api';
import type { ShoppingGroup } from '../grouping';
import { NoteInput } from './NoteInput';

/** The entries of an item in its sheet: amounts, notes, where they come from, removing single ones. */
export function OpenedEntries({
  group,
  done,
  recipes,
  onClose,
  onRemove,
}: {
  group: ShoppingGroup;
  done: boolean;
  recipes: WithId<Recipe>[];
  onClose: () => void;
  onRemove: (entries: WithId<ShoppingItem>[], name: string) => void;
}) {
  const { t } = useI18n();
  const { household, people } = useReadySession();

  /** Entries someone typed in say who did. Those from a recipe name it, and say who added it below. */
  function origin(source: ShoppingSource, personId: string): { title: string; detail?: string } {
    const name = people.find((p) => p.id === personId)?.displayName ?? t('shopping.unknownPerson');
    if (source.type === 'manual') return { title: t('shopping.addedBy', { name }) };
    const fromPlan = source.type === 'mealPlan';
    return {
      title: recipes.find((r) => r.id === source.recipeId)?.name ?? t(fromPlan ? 'shopping.mealPlan' : 'nav.recipe'),
      detail: t(fromPlan ? 'shopping.fromMealPlan' : 'shopping.fromRecipe', { name }),
    };
  }

  return (
    <FormSection title={done ? t('shopping.done') : t('shopping.onList')}>
      <Card>
        {group.items.map((item) => {
          const recipeId = item.source.type === 'manual' ? undefined : item.source.recipeId;
          const recipeExists = recipes.some((r) => r.id === recipeId);
          return (
            <EntryRow
              key={item.id}
              item={item}
              {...origin(item.source, item.createdBy)}
              onChangeAmount={(amount, unit) => setShoppingItemAmount(household.id, item.id, amount, unit)}
              onChangeNote={(note) => setShoppingItemNote(household.id, item.id, note)}
              onOpenRecipe={
                recipeId && recipeExists
                  ? () => {
                      onClose();
                      router.push({ pathname: '/recipe/[id]', params: { id: recipeId } });
                    }
                  : undefined
              }
              // With a single entry, "Remove from list" in the menu does the same.
              onDelete={group.items.length > 1 ? () => onRemove([item], group.name) : undefined}
            />
          );
        })}
      </Card>
    </FormSection>
  );
}

/** An entry of the item: editable amount and note, where it comes from (a link for recipes), delete. */
function EntryRow({
  item,
  title,
  detail,
  onChangeAmount,
  onChangeNote,
  onOpenRecipe,
  onDelete,
}: {
  item: WithId<ShoppingItem>;
  title: string;
  detail?: string;
  onChangeAmount: (amount?: number, unit?: Unit) => void;
  onChangeNote: (note: string) => void;
  onOpenRecipe?: () => void;
  onDelete?: () => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const stored = item.amount !== undefined ? formatAmount(item.amount, item.unit ?? 'stk', language) : '';

  function commit(text: string) {
    const parsed = parseAmount(text);
    // Not readable: the field shows the stored value again.
    if (!parsed) return false;
    if (parsed.amount !== item.amount || parsed.unit !== item.unit) onChangeAmount(parsed.amount, parsed.unit);
  }

  return (
    <View style={styles.entry}>
      <View style={styles.source}>
        <CommitInput
          style={styles.entryAmount}
          value={stored}
          onCommit={commit}
          allowEmpty
          placeholder={t('shopping.amount')}
          accessibilityLabel={t('shopping.amountOf')}
        />
        <Pressable
          style={styles.origin}
          accessibilityRole={onOpenRecipe ? 'link' : undefined}
          disabled={!onOpenRecipe}
          onPress={onOpenRecipe}
        >
          <View style={styles.originText}>
            <Text style={styles.originTitle} numberOfLines={1}>
              {title}
            </Text>
            {detail && <Text style={styles.originDetail}>{detail}</Text>}
          </View>
          {onOpenRecipe && <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
        </Pressable>
        {onDelete && (
          <Pressable
            style={styles.entryDelete}
            accessibilityRole="button"
            accessibilityLabel={t('shopping.deleteEntry')}
            onPress={onDelete}
          >
            {/* Muted: red is for removing the item from the list as a whole. */}
            <Ionicons name="trash-outline" size={20} color={colors.muted} />
          </Pressable>
        )}
      </View>
      <NoteInput value={item.note} onChange={onChangeNote} />
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  entryDelete: { width: 48, height: 48, marginRight: -spacing.m, alignItems: 'center', justifyContent: 'center' },
  entry: { padding: spacing.s, gap: spacing.s },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingRight: spacing.s },
  entryAmount: { width: 104, paddingVertical: spacing.s },
  origin: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.s, minHeight: 48 },
  originText: { flex: 1 },
  originTitle: { fontSize: 16, color: colors.text },
  originDetail: { fontSize: 13, color: colors.muted, marginTop: 2 },
}));
