import { Pressable, Text, View } from 'react-native';
import type { Language } from '../../../i18n/core';
import { createStyles, spacing } from '../../../ui/theme';
import { dayOfMonth, daysFrom, longDay, weekdayShort } from '../dates';
import { PICK_DAYS } from '../view';

/**
 * Days in rows of seven to pick one from, beginning with `first`. The plan uses it wherever a day is
 * chosen: how far the plan goes, where a dish moves to, and how far the settings of a day reach.
 */
export function DayGrid({
  first,
  count = PICK_DAYS,
  selected,
  from,
  marked,
  disabled,
  language,
  onPick,
}: {
  first: string;
  count?: number;
  selected?: string;
  /** The days from here to `selected` belong to it, e.g. the days of the plan. */
  from?: string;
  /** Days that get a dot. */
  marked?: ReadonlySet<string>;
  disabled?: (date: string) => boolean;
  language: Language;
  onPick: (date: string) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.grid}>
      {daysFrom(first, count).map((date) => {
        const isSelected = date === selected;
        const within = from !== undefined && selected !== undefined && date >= from && date < selected;
        const off = disabled?.(date) ?? false;
        return (
          <View key={date} style={styles.slot}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={longDay(date, language)}
              accessibilityState={{ selected: isSelected, disabled: off }}
              disabled={off}
              style={[styles.day, within && styles.within, isSelected && styles.selected, off && styles.off]}
              onPress={() => onPick(date)}
            >
              <Text style={[styles.weekday, within && styles.withinText, isSelected && styles.selectedText]}>
                {weekdayShort(date, language)}
              </Text>
              <Text style={[styles.number, within && styles.withinText, isSelected && styles.selectedText]}>
                {dayOfMonth(date)}
              </Text>
              <View style={[styles.dot, marked?.has(date) && (isSelected ? styles.dotSelected : styles.dotOn)]} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  // Seven in a row. The space between them is inside the slots, so that the rows fill the width exactly.
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -spacing.xs / 2,
  },
  slot: { width: `${100 / 7}%`, padding: spacing.xs / 2 },
  day: {
    alignItems: 'center',
    minHeight: 52,
    paddingTop: 6,
    paddingBottom: spacing.xs,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  within: { borderColor: colors.primary, backgroundColor: colors.tint },
  selected: { borderColor: colors.primary, backgroundColor: colors.primary },
  off: { opacity: 0.35 },
  weekday: { fontSize: 11, color: colors.muted },
  number: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  withinText: { color: colors.primary },
  selectedText: { color: colors.primaryText },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 2 },
  dotOn: { backgroundColor: colors.primary },
  dotSelected: { backgroundColor: colors.primaryText },
}));
