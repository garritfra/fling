import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { SelectButton, SelectionHeader, type Selection } from '../../../ui/selection';
import { createStyles, spacing, useColors } from '../../../ui/theme';

/** The top of a list: its name, which leads to the other lists, or what is selected. */
export function ListHeader({
  title,
  selection,
  visible,
  canSelect,
  dueElsewhere = 0,
  onSwitchList,
  sharing,
  action,
}: {
  title: string;
  selection: Selection;
  /** The keys of the rows that are shown. */
  visible: string[];
  canSelect: boolean;
  /** How many entries on other lists are due. */
  dueElsewhere?: number;
  /** Missing if there is only this one. */
  onSwitchList?: () => void;
  /** For a shared list, instead of the household's name: who uses it. */
  sharing?: { text: string; onPress: () => void };
  /** At the end of the header, e.g. a `MoreButton`. */
  action?: ReactNode;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { households, household } = useSession();
  const householdName = households.length > 1 && !sharing ? household?.name : undefined;
  const due = dueElsewhere > 0 ? t('due.elsewhere', { count: dueElsewhere }) : undefined;
  return (
    <View style={[styles.header, (householdName || due || sharing) && styles.tall]}>
      {selection.active ? (
        <SelectionHeader selection={selection} visible={visible} />
      ) : (
        <>
          <View style={styles.titles}>
            <ListTitle title={title} due={due} householdName={householdName} onSwitchList={onSwitchList} />
            {sharing && <SharingLine {...sharing} />}
          </View>
          {canSelect && <SelectButton onPress={() => selection.start()} />}
          {action}
        </>
      )}
    </View>
  );
}

function ListTitle({
  title,
  due,
  householdName,
  onSwitchList,
}: {
  title: string;
  due?: string;
  householdName?: string;
  onSwitchList?: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  // Without other lists, the title is no button and the heading itself.
  return (
    <View accessibilityRole={onSwitchList && 'header'}>
      <Pressable
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole={onSwitchList ? 'button' : 'header'}
        accessibilityLabel={onSwitchList && [t('lists.switch', { name: title }), due].filter(Boolean).join('. ')}
        disabled={!onSwitchList}
        onPress={onSwitchList}
      >
        <View style={styles.switcher}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {onSwitchList && <Ionicons name="chevron-down" size={22} color={colors.muted} />}
        </View>
        {(due || householdName) && (
          <Text style={styles.line} numberOfLines={1}>
            {due && <Text style={styles.due}>{due}</Text>}
            {due && householdName && ' · '}
            {householdName}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

function SharingLine({ text, onPress }: NonNullable<ComponentProps<typeof ListHeader>['sharing']>) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      style={({ pressed }) => [styles.sharing, pressed && styles.pressed]}
      accessibilityRole="button"
      hitSlop={{ bottom: 12 }}
      onPress={onPress}
    >
      <Ionicons name="people-outline" size={16} color={colors.primary} />
      <Text style={[styles.line, styles.sharingText]} numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: spacing.l, paddingTop: spacing.m },
  // Same height as with a second line, so that the rows do not move when selecting.
  tall: { minHeight: 71 },
  titles: { flex: 1 },
  pressed: { opacity: 0.6 },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { flexShrink: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  line: { fontSize: 15, color: colors.muted },
  due: { color: colors.primary },
  sharing: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: spacing.xs },
  sharingText: { flexShrink: 1, color: colors.primary },
}));
