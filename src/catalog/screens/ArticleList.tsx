import { memo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import type { Ingredient, Label, WithId } from '../../../schema';
import { FeedbackLink } from '../../core/screens/FeedbackLink';
import { useI18n, type Translate } from '../../i18n';
import { SelectionMark } from '../../ui/selection';
import { createStyles, spacing } from '../../ui/theme';

export interface Article {
  ingredient: WithId<Ingredient>;
  /** Only labels that still exist, in the order of the list "All". */
  labels: WithId<Label>[];
}

function labelText(t: Translate, article: Article): string {
  return article.labels.length > 0 ? article.labels.map((label) => label.name).join(' · ') : t('labels.none');
}

/** Memoized so that the chips and the input do not have to wait for the list. */
export const ArticleList = memo(function ArticleList({
  articles,
  emptyText,
  selected,
  onPress,
  onLongPress,
}: {
  articles: Article[];
  emptyText: string;
  /** `null` while nothing is being selected. */
  selected: readonly string[] | null;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <FlatList
      data={articles}
      extraData={selected}
      // Half the default: all rendered rows change when a selection starts. Still five screens in each direction.
      windowSize={11}
      keyExtractor={(article) => article.ingredient.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListEmptyComponent={<Text style={styles.empty}>{emptyText}</Text>}
      ListFooterComponent={selected ? undefined : <FeedbackLink />}
      renderItem={({ item }) => (
        <ArticleRow
          id={item.ingredient.id}
          name={item.ingredient.name}
          labels={labelText(t, item)}
          pantryStaple={item.ingredient.pantryStaple}
          selected={selected?.includes(item.ingredient.id)}
          onPress={onPress}
          onLongPress={onLongPress}
        />
      )}
    />
  );
});

/** Memoized with plain values: only rows that show something new render again. */
const ArticleRow = memo(function ArticleRow({
  id,
  name,
  labels,
  pantryStaple,
  selected,
  onPress,
  onLongPress,
}: {
  id: string;
  name: string;
  labels: string;
  pantryStaple: boolean;
  selected?: boolean;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Pressable
      style={styles.row}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      onPress={() => onPress(id)}
      onLongPress={() => onLongPress(id)}
    >
      {selected !== undefined && <SelectionMark selected={selected} />}
      <View style={styles.rowText}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.detail}>{labels}</Text>
      </View>
      {pantryStaple && <Text style={styles.detail}>{t('items.pantry')}</Text>}
    </Pressable>
  );
});

const useStyles = createStyles((colors) => ({
  list: { paddingHorizontal: spacing.l, paddingTop: spacing.m, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    padding: spacing.m,
  },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
}));
