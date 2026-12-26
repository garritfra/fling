import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import type { ShoppingItem, WithId } from '../../../../schema';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useInstant } from '../../../core/useInstant';
import { useI18n } from '../../../i18n';
import { SelectionMark } from '../../../ui/selection';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { formatTotals, type ShoppingGroup } from '../grouping';

export interface Section {
  key: string;
  kind: 'label' | 'other' | 'unlabeled' | 'hidden' | 'done';
  title: string;
  data: ShoppingGroup[];
}

/** An item can be on the list twice: with open and with done entries. */
export const rowKey = (ingredientId: string, done: boolean) => `${done ? 'done' : 'open'}:${ingredientId}`;

/** Memoized so that the chips and the input do not have to wait for the list. */
export const GroupList = memo(function GroupList({
  sections,
  hiddenCount,
  loaded,
  unread,
  onCheck,
  onOpen,
  onShowAll,
  onSort,
  onClear,
  selected,
  onToggle,
  onStartSelection,
}: {
  sections: Section[];
  hiddenCount: number;
  loaded: boolean;
  /** Ingredient IDs that others have added since the last visit. */
  unread: Set<string>;
  onCheck: (ingredientId: string, checked: boolean) => void;
  onOpen: (ingredientId: string, done: boolean) => void;
  onShowAll: () => void;
  onSort: (ingredientIds: string[]) => void;
  onClear: (done: WithId<ShoppingItem>[]) => void;
  /** Row keys, `null` while nothing is being selected. */
  selected: readonly string[] | null;
  onToggle: (key: string) => void;
  onStartSelection: (key: string) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const extraData = useMemo(() => ({ selected, unread }), [selected, unread]);
  return (
    <SectionList
      sections={sections}
      extraData={extraData}
      keyExtractor={(group) => group.ingredientId}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={loaded ? <Text style={styles.empty}>{t('shopping.empty')}</Text> : undefined}
      ListFooterComponent={loaded && !selected ? <FeedbackLink /> : undefined}
      renderSectionHeader={({ section }) => {
        if (section.kind === 'hidden') {
          return (
            <Pressable style={styles.hidden} onPress={onShowAll}>
              <Text style={styles.hiddenText}>{t('shopping.hidden', { count: hiddenCount })}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          );
        }
        return (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {!selected && section.kind === 'unlabeled' && (
              <Pressable hitSlop={8} onPress={() => onSort(section.data.flatMap((g) => g.ingredient?.id ?? []))}>
                <Text style={styles.action}>{t('items.sort')}</Text>
              </Pressable>
            )}
            {!selected && section.kind === 'done' && (
              <Pressable hitSlop={8} onPress={() => onClear(section.data.flatMap((g) => g.items))}>
                <Text style={styles.action}>{t('shopping.clearDone')}</Text>
              </Pressable>
            )}
          </View>
        );
      }}
      renderItem={({ item: group, section }) => (
        <GroupRow
          ingredientId={group.ingredientId}
          name={group.name}
          amount={formatTotals(group.totals, language)}
          done={section.kind === 'done'}
          unread={section.kind !== 'done' && unread.has(group.ingredientId)}
          onCheck={onCheck}
          onOpen={onOpen}
          selected={selected?.includes(rowKey(group.ingredientId, section.kind === 'done'))}
          onToggle={onToggle}
          onStartSelection={onStartSelection}
        />
      )}
    />
  );
});

/** Memoized with plain values: only rows that show something new render again. */
const GroupRow = memo(function GroupRow({
  ingredientId,
  name,
  amount,
  done,
  unread,
  onCheck,
  onOpen,
  selected,
  onToggle,
  onStartSelection,
}: {
  ingredientId: string;
  name: string;
  amount: string;
  done: boolean;
  unread: boolean;
  onCheck: (ingredientId: string, checked: boolean) => void;
  onOpen: (ingredientId: string, done: boolean) => void;
  /** `undefined` while nothing is being selected. */
  selected?: boolean;
  onToggle: (key: string) => void;
  onStartSelection: (key: string) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  // The check mark reacts to the tap itself. The row moves to its new section once the change is stored.
  const [checked, setCheckedNow] = useInstant(done);
  const key = rowKey(ingredientId, done);

  if (selected !== undefined) {
    return (
      <Pressable
        style={styles.row}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        onPress={() => onToggle(key)}
      >
        <SelectionMark selected={selected} />
        <View style={styles.rowText}>
          <Text style={[styles.name, done && styles.doneText]}>{name}</Text>
          <Text style={styles.amount}>{amount}</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <View style={styles.row}>
      <Pressable
        hitSlop={8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => {
          // Still on its way: a second tap would act on entries that are about to change.
          if (checked !== done) return;
          setCheckedNow(!checked);
          onCheck(ingredientId, !checked);
        }}
      >
        <Ionicons
          name={checked ? 'checkmark-circle' : 'ellipse-outline'}
          size={26}
          color={checked ? colors.muted : colors.primary}
        />
      </Pressable>
      <Pressable
        style={styles.rowText}
        accessibilityRole="button"
        onPress={() => onOpen(ingredientId, done)}
        onLongPress={() => onStartSelection(key)}
      >
        <Text style={[styles.name, checked && styles.doneText]}>{name}</Text>
        {unread && !checked && <Text style={styles.new}>{t('shopping.new')}</Text>}
        <Text style={styles.amount}>{amount}</Text>
      </Pressable>
    </View>
  );
});

const useStyles = createStyles((colors) => ({
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.l,
    marginBottom: spacing.s,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  action: { color: colors.primary, fontWeight: '600' },
  hidden: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.l,
    paddingVertical: spacing.s,
  },
  hiddenText: { color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  rowText: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 17, color: colors.text, flexShrink: 1 },
  doneText: { color: colors.muted, textDecorationLine: 'line-through' },
  // Pushes the amount to the end of the row.
  new: {
    marginLeft: spacing.s,
    marginRight: 'auto',
    paddingHorizontal: spacing.s,
    borderRadius: 10,
    overflow: 'hidden',
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.primaryText,
    backgroundColor: colors.primary,
  },
  amount: { fontSize: 15, color: colors.muted, marginLeft: spacing.s },
}));
