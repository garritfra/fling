import { memo, useEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';
import type { Label, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { ALL_LIST_ID } from '../../lib/lists';
import { Chip } from '../../ui/components';
import { createStyles, spacing } from '../../ui/theme';

/** ID of a label, or `ALL_LIST_ID` for all items. */
export const FilterBar = memo(function FilterBar({
  labels,
  selected,
  onSelect,
}: {
  labels: WithId<Label>[];
  selected: string;
  onSelect: (labelId: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const bar = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<string, number>());

  // The filter may be chosen elsewhere (label management), and its chip may be far to the right.
  function reveal(id: string) {
    const x = positions.current.get(id);
    if (x !== undefined) bar.current?.scrollTo({ x: Math.max(0, x - spacing.xl * 2), animated: true });
  }
  useEffect(() => reveal(selected), [selected]);

  return (
    <ScrollView
      ref={bar}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.filterBar}
      contentContainerStyle={styles.filterBarContent}
      keyboardShouldPersistTaps="handled"
    >
      {[{ id: ALL_LIST_ID, name: t('list.all') }, ...labels].map(({ id, name }) => (
        <View
          key={id}
          onLayout={({ nativeEvent }) => {
            const known = positions.current.has(id);
            positions.current.set(id, nativeEvent.layout.x);
            if (!known && id === selected) reveal(id);
          }}
        >
          <Chip label={name} selected={id === selected} onPress={() => onSelect(id)} />
        </View>
      ))}
    </ScrollView>
  );
});

const useStyles = createStyles(() => ({
  // Do not shrink: otherwise a long list squeezes the chips.
  filterBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.m },
  filterBarContent: { paddingHorizontal: spacing.l, gap: spacing.s, alignItems: 'center' },
}));
