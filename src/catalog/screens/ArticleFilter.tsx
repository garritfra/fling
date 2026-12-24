import { memo } from 'react';
import { ScrollView } from 'react-native';
import type { Label, WithId } from '../../../schema';
import { useI18n, type Translate } from '../../i18n';
import { Chip } from '../../ui/components';
import { createStyles, spacing } from '../../ui/theme';
import type { Article } from './ArticleList';

export type Filter = { type: 'all' } | { type: 'unlabeled' } | { type: 'label'; labelId: string };

export const ALL: Filter = { type: 'all' };

export function inFilter(article: Article, filter: Filter): boolean {
  if (filter.type === 'all') return true;
  if (filter.type === 'unlabeled') return article.labels.length === 0;
  return article.labels.some((label) => label.id === filter.labelId);
}

/** `undefined` for "All". */
export function filterName(t: Translate, filter: Filter, labels: WithId<Label>[]): string | undefined {
  if (filter.type === 'all') return undefined;
  if (filter.type === 'unlabeled') return t('labels.none');
  return labels.find((label) => label.id === filter.labelId)?.name;
}

export const FilterBar = memo(function FilterBar({
  labels,
  unlabeledCount,
  selected,
  onSelect,
}: {
  labels: WithId<Label>[];
  unlabeledCount: number;
  selected: Filter;
  onSelect: (filter: Filter) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.filterBar}
      contentContainerStyle={styles.filterBarContent}
      keyboardShouldPersistTaps="handled"
    >
      <Chip label={t('list.all')} selected={selected.type === 'all'} onPress={() => onSelect(ALL)} />
      {unlabeledCount > 0 && (
        <Chip
          label={t('items.unlabeledCount', { count: unlabeledCount })}
          selected={selected.type === 'unlabeled'}
          onPress={() => onSelect({ type: 'unlabeled' })}
        />
      )}
      {labels.map((label) => (
        <Chip
          key={label.id}
          label={label.name}
          selected={selected.type === 'label' && selected.labelId === label.id}
          onPress={() => onSelect({ type: 'label', labelId: label.id })}
        />
      ))}
    </ScrollView>
  );
});

const useStyles = createStyles((colors) => ({
  // Do not shrink: otherwise a long list squeezes the chips.
  filterBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.m },
  filterBarContent: { paddingHorizontal: spacing.l, gap: spacing.s, alignItems: 'center' },
}));
