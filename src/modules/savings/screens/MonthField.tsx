import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Card, Row } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { monthNames, monthText } from '../dates';
import { currentMonth } from '../outlook';

/** A month and year, or none. Opens below the row. */
export function MonthField({
  title,
  value,
  now,
  startOpen = false,
  onChange,
}: {
  title: string;
  /** 'YYYY-MM' */
  value: string | undefined;
  now: number;
  startOpen?: boolean;
  onChange: (month: string | undefined) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(startOpen);
  const today = new Date(now);
  // Towards the end of a year, hardly anyone means the few months that are left of it.
  const [year, setYear] = useState(() =>
    value ? Number(value.slice(0, 4)) : new Date(today.getFullYear(), today.getMonth() + 3).getFullYear(),
  );
  const arrow = (name: 'chevron-back' | 'chevron-forward', label: string, step: number) => (
    <Pressable style={styles.arrow} accessibilityRole="button" accessibilityLabel={label} onPress={() => setYear(year + step)}>
      <Ionicons name={name} size={20} color={colors.primary} />
    </Pressable>
  );
  return (
    <Card>
      <Row
        title={title}
        value={value ? monthText(value, language) : t('savings.noDate')}
        trailing={<Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <View style={styles.picker}>
          <View style={styles.year}>
            {arrow('chevron-back', t('savings.previousYear'), -1)}
            <Text style={styles.yearText}>{year}</Text>
            {arrow('chevron-forward', t('savings.nextYear'), 1)}
          </View>
          <View style={styles.months}>
            {monthNames(language).map((name, index) => {
              const month = `${year}-${String(index + 1).padStart(2, '0')}`;
              const selected = month === value;
              const past = month < currentMonth(now) && !selected;
              return (
                <Pressable
                  key={month}
                  style={[styles.month, selected && styles.selected, past && styles.past]}
                  disabled={past}
                  accessibilityRole="button"
                  accessibilityLabel={monthText(month, language)}
                  aria-pressed={selected}
                  onPress={() => {
                    onChange(month);
                    setOpen(false);
                  }}
                >
                  <Text style={[styles.monthText, selected && styles.selectedText]}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {open && value && (
        <Row
          title={t('savings.noDate')}
          onPress={() => {
            onChange(undefined);
            setOpen(false);
          }}
        />
      )}
    </Card>
  );
}

const useStyles = createStyles((colors) => ({
  picker: { padding: spacing.m, gap: spacing.s },
  year: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.m },
  yearText: { fontSize: 17, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  arrow: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  months: { flexDirection: 'row', flexWrap: 'wrap' },
  month: { width: '25%', height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  past: { opacity: 0.35 },
  monthText: { fontSize: 15, color: colors.text },
  selected: { backgroundColor: colors.primary },
  selectedText: { color: colors.primaryText, fontWeight: '600' },
}));
