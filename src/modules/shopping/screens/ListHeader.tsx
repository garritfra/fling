import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { SelectButton, SelectionHeader, type Selection } from '../../../ui/selection';
import { createStyles, spacing, useColors } from '../../../ui/theme';

/** The top of a list: its name, which leads to the other lists, or what is selected. */
export function ListHeader({
  title,
  selection,
  visible,
  canSelect,
  onSwitchList,
  action,
}: {
  title: string;
  selection: Selection;
  /** The keys of the rows that are shown. */
  visible: string[];
  canSelect: boolean;
  onSwitchList: () => void;
  /** At the end of the header, e.g. a `MoreButton`. */
  action?: ReactNode;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { households, household } = useReadySession();
  return (
    <View style={[styles.header, households.length > 1 && styles.tall]}>
      {selection.active ? (
        <SelectionHeader selection={selection} visible={visible} />
      ) : (
        <>
          <View style={styles.titles} accessibilityRole="header">
            <Pressable
              style={({ pressed }) => pressed && styles.pressed}
              accessibilityRole="button"
              accessibilityLabel={t('lists.switch', { name: title })}
              onPress={onSwitchList}
            >
              <View style={styles.switcher}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
                <Ionicons name="chevron-down" size={22} color={colors.muted} />
              </View>
              {households.length > 1 && (
                <Text style={styles.household} numberOfLines={1}>
                  {household.name}
                </Text>
              )}
            </Pressable>
          </View>
          {canSelect && <SelectButton onPress={() => selection.start()} />}
          {action}
        </>
      )}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: spacing.l, paddingTop: spacing.m },
  // Same height as with the household's name, so that the rows do not move when selecting.
  tall: { minHeight: 71 },
  titles: { flex: 1 },
  pressed: { opacity: 0.6 },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { flexShrink: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  household: { fontSize: 15, color: colors.muted },
}));
