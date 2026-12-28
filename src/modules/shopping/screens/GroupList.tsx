import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { Pressable, SectionList, Text } from 'react-native';
import type { ShoppingItem, WithId } from '../../../../schema';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useI18n } from '../../../i18n';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { formatTotals, type ShoppingGroup } from '../grouping';
import { CheckRow, RowsAction, RowsHeader } from './CheckRow';

export interface Section {
  key: string;
  kind: 'label' | 'unlabeled' | 'hidden' | 'done';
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
          <RowsHeader title={section.title}>
            {!selected && section.kind === 'unlabeled' && (
              <RowsAction title={t('items.sort')} onPress={() => onSort(section.data.flatMap((g) => g.ingredient?.id ?? []))} />
            )}
            {!selected && section.kind === 'done' && (
              <RowsAction title={t('shopping.clearDone')} onPress={() => onClear(section.data.flatMap((g) => g.items))} />
            )}
          </RowsHeader>
        );
      }}
      renderItem={({ item: group, section }) => (
        <CheckRow
          id={group.ingredientId}
          selectionKey={rowKey(group.ingredientId, section.kind === 'done')}
          name={group.name}
          amount={formatTotals(group.totals, language)}
          note={group.notes.join(' · ')}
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

const useStyles = createStyles((colors) => ({
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  hidden: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.l,
    paddingVertical: spacing.s,
  },
  hiddenText: { color: colors.muted },
}));
