import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo, type ReactElement } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import type { Ingredient, Label, WithId } from '../../../schema';
import { useInstant } from '../../core/useInstant';
import { useI18n } from '../../i18n';
import { SelectionMark } from '../../ui/selection';
import { createStyles, spacing, useColors } from '../../ui/theme';

export interface Article {
  ingredient: WithId<Ingredient>;
  /** Only labels that still exist, in the order of the list "All". */
  labels: WithId<Label>[];
}

export interface ArticleSection {
  key: string;
  /** Left out if there is only one section. */
  title?: string;
  data: Article[];
}

/** No label, and nobody has decided yet that none fits. */
export const isUnsorted = ({ ingredient, labels }: Article) => labels.length === 0 && !ingredient.fitsNoLabel;

/**
 * A section per label in the order of the list "All", then what fits none and what still has to be sorted.
 * Like on the shopping list, an item is only under its first label.
 */
export function sectionsByLabel(
  articles: Article[],
  labels: WithId<Label>[],
  titles: { other: string; unlabeled: string },
): ArticleSection[] {
  const byLabel = new Map<string | undefined, Article[]>();
  for (const article of articles) {
    const key = article.labels[0]?.id;
    const section = byLabel.get(key);
    if (section) section.push(article);
    else byLabel.set(key, [article]);
  }
  const withoutLabel = byLabel.get(undefined) ?? [];
  const other = withoutLabel.filter((article) => !isUnsorted(article));
  const unlabeled = withoutLabel.filter(isUnsorted);
  return [
    ...labels.flatMap((label) => {
      const data = byLabel.get(label.id);
      return data ? [{ key: label.id, title: label.name, data }] : [];
    }),
    ...(other.length > 0 ? [{ key: 'other', title: titles.other, data: other }] : []),
    ...(unlabeled.length > 0 ? [{ key: 'unlabeled', title: titles.unlabeled, data: unlabeled }] : []),
  ];
}

/** Memoized so that the chips and the input do not have to wait for the list. */
export const ArticleList = memo(function ArticleList({
  sections,
  emptyText,
  header,
  footer,
  detailOf,
  onList,
  openId,
  selected,
  onPress,
  onLongPress,
  onAdd,
}: {
  sections: ArticleSection[];
  emptyText: string;
  header?: ReactElement;
  footer?: ReactElement;
  /** Second line of a row. */
  detailOf?: (article: Article) => string | undefined;
  /** Amounts of the open entries on the shopping list, by item. `undefined` while they are loading. */
  onList?: ReadonlyMap<string, string>;
  /** Shown next to the list. */
  openId?: string;
  /** `null` while nothing is being selected. */
  selected: readonly string[] | null;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
  onAdd: (id: string) => void;
}) {
  const styles = useStyles();
  const extraData = useMemo(() => ({ selected, onList, openId, detailOf }), [selected, onList, openId, detailOf]);
  return (
    <SectionList
      sections={sections}
      extraData={extraData}
      // Half the default: all rendered rows change when a selection starts. Still five screens in each direction.
      windowSize={11}
      keyExtractor={(article) => article.ingredient.id}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      ListEmptyComponent={emptyText ? <Text style={styles.empty}>{emptyText}</Text> : undefined}
      renderSectionHeader={({ section }) =>
        section.title ? (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.count}>{section.data.length}</Text>
          </View>
        ) : null
      }
      renderItem={({ item, index, section }) => {
        const { id, name, pantryStaple } = item.ingredient;
        return (
          <ArticleRow
            id={id}
            name={name}
            detail={detailOf?.(item)}
            pantryStaple={pantryStaple}
            onList={onList?.has(id)}
            amount={onList?.get(id)}
            first={index === 0}
            last={index === section.data.length - 1}
            open={id === openId}
            selected={selected?.includes(id)}
            onPress={onPress}
            onLongPress={onLongPress}
            onAdd={onAdd}
          />
        );
      }}
    />
  );
});

/** Memoized with plain values: only rows that show something new render again. */
const ArticleRow = memo(function ArticleRow({
  id,
  name,
  detail,
  pantryStaple,
  onList,
  amount,
  first,
  last,
  open,
  selected,
  onPress,
  onLongPress,
  onAdd,
}: {
  id: string;
  name: string;
  detail?: string;
  pantryStaple: boolean;
  /** `undefined` while that is not known yet. */
  onList?: boolean;
  amount?: string;
  first: boolean;
  last: boolean;
  open: boolean;
  /** `undefined` while nothing is being selected. */
  selected?: boolean;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
  onAdd: (id: string) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const selecting = selected !== undefined;
  // The mark reacts to the tap itself, not only once the entry is stored.
  const [shownOnList, setShownOnList] = useInstant(onList);
  const status = [pantryStaple && t('items.pantry'), shownOnList && amount].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, first && styles.first, last && styles.last, open && styles.open]}>
      {!first && <View style={styles.line} />}
      <Pressable
        style={styles.main}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityLabel={shownOnList && !selecting ? [t('items.isOnList', { name }), detail, status].filter(Boolean).join(', ') : undefined}
        onPress={() => onPress(id)}
        onLongPress={() => onLongPress(id)}
      >
        {selecting && <SelectionMark selected={selected} />}
        <View style={styles.rowText}>
          <Text style={styles.name}>{name}</Text>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
        {status !== '' && <Text style={styles.status}>{status}</Text>}
        {shownOnList && !selecting && <Ionicons name="checkmark-circle" size={24} color={colors.primary} />}
      </Pressable>
      {shownOnList === false && !selecting && (
        <Pressable
          style={styles.add}
          accessibilityRole="button"
          accessibilityLabel={t('shopping.addSuggestion', { name })}
          onPress={() => {
            setShownOnList(true);
            onAdd(id);
          }}
        >
          <Ionicons name="add" size={24} color={colors.primary} />
        </Pressable>
      )}
    </View>
  );
});

const useStyles = createStyles((colors) => ({
  list: { paddingHorizontal: spacing.l, paddingTop: spacing.m, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.l, marginBottom: spacing.s },
  sectionTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  count: { fontSize: 13, color: colors.muted },
  // Together, the rows of a section look like a `Card`.
  row: { flexDirection: 'row', backgroundColor: colors.surface },
  first: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  last: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  open: { backgroundColor: colors.border },
  line: { position: 'absolute', top: 0, left: spacing.l, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: 48,
    paddingLeft: spacing.l,
    // The mark is where the button to add the item was.
    paddingRight: spacing.m,
    paddingVertical: spacing.s,
  },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  status: { fontSize: 13, color: colors.muted },
  add: { width: 48, alignItems: 'center', justifyContent: 'center' },
}));
