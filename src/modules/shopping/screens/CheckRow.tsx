import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useInstant } from '../../../core/useInstant';
import { useI18n } from '../../../i18n';
import { SelectionMark } from '../../../ui/selection';
import { createStyles, spacing, useColors } from '../../../ui/theme';

/** The rows of the shopping list. The other lists look the same. */

/** Title of a section, with what can be done with all of its rows (`RowsAction`). */
export function RowsHeader({ title, children }: { title: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

export function RowsAction({ title, onPress }: { title: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" style={styles.actionButton} onPress={onPress}>
      <Text style={styles.action}>{title}</Text>
    </Pressable>
  );
}

/** Memoized with plain values: only rows that show something new render again. */
export const CheckRow = memo(function CheckRow({
  id,
  selectionKey,
  name,
  detail,
  detailTone,
  amount = '',
  note = '',
  done,
  unread,
  onCheck,
  onOpen,
  selected,
  onToggle,
  onStartSelection,
}: {
  id: string;
  /** The key of the row in the selection. */
  selectionKey: string;
  name: string;
  /** Below the name and the note. */
  detail?: string;
  detailTone?: 'accent' | 'danger';
  amount?: string;
  /** Below the name. The sheet of the entry shows all of a long one. */
  note?: string;
  done: boolean;
  unread: boolean;
  onCheck: (id: string, checked: boolean) => void;
  onOpen: (id: string, done: boolean) => void;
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
  const noteText = note !== '' && (
    <Text style={styles.note} numberOfLines={3}>
      {note}
    </Text>
  );
  const detailText = (crossedOut: boolean) =>
    !!detail && <Text style={[styles.detail, !crossedOut && detailTone && styles[detailTone]]}>{detail}</Text>;

  if (selected !== undefined) {
    return (
      <Pressable
        style={[styles.row, styles.selectable]}
        accessibilityRole="checkbox"
        aria-checked={selected}
        onPress={() => onToggle(selectionKey)}
      >
        <SelectionMark selected={selected} />
        <View style={styles.rowText}>
          <View style={styles.line}>
            <Text style={[styles.name, done && styles.doneText]}>{name}</Text>
            <Text style={styles.amount}>{amount}</Text>
          </View>
          {noteText}
          {detailText(done)}
        </View>
      </Pressable>
    );
  }
  return (
    <View style={styles.row}>
      <Pressable
        style={styles.check}
        accessibilityRole="checkbox"
        accessibilityLabel={name}
        aria-checked={checked}
        onPress={() => {
          // Still on its way: a second tap would act on entries that are about to change.
          if (checked !== done) return;
          setCheckedNow(!checked);
          onCheck(id, !checked);
        }}
      >
        <Ionicons
          name={checked ? 'checkmark-circle' : 'ellipse-outline'}
          size={26}
          color={checked ? colors.muted : colors.primary}
        />
      </Pressable>
      <Pressable
        style={[styles.rowText, styles.open]}
        accessibilityRole="button"
        onPress={() => onOpen(id, done)}
        onLongPress={() => onStartSelection(selectionKey)}
      >
        <View style={styles.line}>
          <Text style={[styles.name, checked && styles.doneText]}>{name}</Text>
          {unread && !checked && <Text style={styles.new}>{t('shopping.new')}</Text>}
          <Text style={styles.amount}>{amount}</Text>
        </View>
        {noteText}
        {detailText(checked)}
      </Pressable>
    </View>
  );
});

const useStyles = createStyles((colors) => ({
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    // Padding instead of a margin, so that the actions can use the space.
    paddingTop: spacing.l,
    paddingBottom: spacing.s,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  actions: { flexDirection: 'row', marginRight: -spacing.s },
  // Fills the header, because browsers ignore `hitSlop`.
  actionButton: {
    marginTop: -spacing.l,
    marginBottom: -spacing.s,
    paddingTop: spacing.l,
    paddingBottom: spacing.s,
    paddingHorizontal: spacing.s,
  },
  action: { color: colors.primary, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    marginBottom: spacing.xs,
  },
  selectable: { gap: spacing.m, padding: spacing.m },
  // The whole start of the row reacts, not only the icon: 50 wide, and as high as the row.
  check: { alignSelf: 'stretch', justifyContent: 'center', padding: spacing.m },
  open: { alignSelf: 'stretch', paddingVertical: spacing.m, paddingRight: spacing.m },
  rowText: { flex: 1, justifyContent: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 17, color: colors.text, flexShrink: 1 },
  detail: { fontSize: 14, color: colors.muted, marginTop: 2 },
  accent: { color: colors.primary, fontWeight: '600' },
  danger: { color: colors.danger, fontWeight: '600' },
  doneText: { color: colors.muted, textDecorationLine: 'line-through' },
  // Pushes the amount to the end of the row.
  new: {
    // Next to a long text, it would break into two lines.
    flexShrink: 0,
    marginLeft: spacing.s,
    marginRight: 'auto',
    paddingHorizontal: spacing.s,
    borderRadius: 16,
    overflow: 'hidden',
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.primaryText,
    backgroundColor: colors.primary,
  },
  amount: { fontSize: 15, color: colors.muted, marginLeft: spacing.s },
  note: { fontSize: 14, color: colors.muted, marginTop: 2 },
}));
