import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useI18n } from '../i18n';
import { addMonths, formatDay, weeksOf } from '../lib/days';
import { createStyles, spacing, useColors } from './theme';

/** Any Monday, for the names of the days. */
const WEEK = Array.from({ length: 7 }, (_, i) => `2024-01-0${i + 1}`);

/** One month to choose a day from. Days before `today` cannot be chosen. */
export function Calendar({ value, today, onChange }: { value?: string; today: string; onChange: (day: string) => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [month, setMonth] = useState(() => addMonths(value && value > today ? value : today, 0));

  const turn = (count: number, icon: 'chevron-back' | 'chevron-forward', label: string, disabled = false) => (
    <Pressable
      style={[styles.turn, disabled && styles.past]}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => setMonth(addMonths(month, count))}
    >
      <Ionicons name={icon} size={22} color={colors.primary} />
    </Pressable>
  );

  return (
    <View>
      <View style={styles.header}>
        {turn(-1, 'chevron-back', t('day.previousMonth'), month <= today)}
        <Text style={styles.month} accessibilityRole="header" accessibilityLiveRegion="polite">
          {formatDay(month, 'month', language)}
        </Text>
        {turn(1, 'chevron-forward', t('day.nextMonth'))}
      </View>
      {/* Each day says its weekday itself. */}
      <View style={styles.week} aria-hidden importantForAccessibility="no-hide-descendants">
        {WEEK.map((day) => (
          <Text key={day} style={styles.weekday}>
            {formatDay(day, 'weekday', language)}
          </Text>
        ))}
      </View>
      {weeksOf(month).map((week, index) => (
        <View key={index} style={styles.week}>
          {week.map((day, weekday) =>
            day ? (
              <Pressable
                key={day}
                style={styles.day}
                accessibilityRole="button"
                accessibilityLabel={formatDay(day, 'full', language)}
                aria-selected={day === value}
                disabled={day < today}
                onPress={() => onChange(day)}
              >
                <View style={[styles.circle, day === today && styles.today, day === value && styles.selected]}>
                  <Text style={[styles.number, day < today && styles.past, day === value && styles.selectedNumber]}>
                    {Number(day.slice(8))}
                  </Text>
                </View>
              </Pressable>
            ) : (
              <View key={weekday} style={styles.day} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  header: { flexDirection: 'row', alignItems: 'center' },
  turn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  month: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: colors.text },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 13, color: colors.muted, paddingVertical: spacing.xs },
  day: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1, borderColor: colors.primary },
  selected: { backgroundColor: colors.primary },
  number: { fontSize: 16, color: colors.text },
  selectedNumber: { color: colors.primaryText, fontWeight: '600' },
  past: { opacity: 0.35 },
}));
