import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { createStyles, spacing } from '../../../ui/theme';
import { RowsHeader } from '../../shopping/screens/CheckRow';
import { monthText, shortMonth } from '../dates';

const HEIGHT = 120;

export interface ChartMonth {
  /** 'YYYY-MM' */
  month: string;
  value: number;
  /** On top of it, in a lighter color. */
  more?: number;
  /** What the amounts are, as text. Also what screen readers get. */
  text: string;
}

/** How it went month by month. A tap on a month shows its amounts, at first the latest one. */
export function MonthChart({
  title,
  months,
  target,
  legend,
}: {
  title: string;
  months: ChartMonth[];
  /** Shown as a line once it is within reach. Before that, it would leave no room for the rest. */
  target?: { amount: number; label: string };
  /** What `value` and `more` are. */
  legend?: [string, string];
}) {
  const { language } = useI18n();
  const styles = useStyles();
  const [chosen, setChosen] = useState<string>();
  const highest = Math.max(...months.map(({ value, more = 0 }) => Math.max(0, value) + Math.max(0, more)));
  // One month is no development.
  if (months.length < 2 || highest <= 0) return null;

  const line = target && highest >= target.amount * 0.4 ? target : undefined;
  const top = Math.max(highest, line?.amount ?? 0);
  const height = (amount: number) => Math.max(0, (amount / top) * HEIGHT);
  const shown = months.find(({ month }) => month === chosen) ?? months[months.length - 1];
  return (
    <>
      <RowsHeader title={title} />
      <View style={styles.card}>
        <View style={styles.readout}>
          <Text style={styles.month}>{monthText(shown.month, language)}</Text>
          <Text style={styles.text}>{shown.text}</Text>
        </View>
        {line && <Text style={styles.lineLabel}>{line.label}</Text>}
        <View style={styles.plot}>
          {line && (
            <View style={[styles.line, { bottom: height(line.amount) }]} pointerEvents="none">
              {Array.from({ length: 40 }, (_, index) => (
                <View key={index} style={styles.dash} />
              ))}
            </View>
          )}
          {months.map(({ month, value, more = 0, text }) => {
            const selected = month === shown.month;
            return (
              <Pressable
                key={month}
                style={styles.slot}
                accessibilityRole="button"
                accessibilityLabel={`${monthText(month, language)}: ${text}`}
                aria-pressed={selected}
                onPress={() => setChosen(month)}
                onHoverIn={() => setChosen(month)}
              >
                <View style={[styles.column, !selected && styles.faded]}>
                  {more > 0 && <View style={[styles.fill, styles.more, styles.end, { height: height(more) }]} />}
                  {value > 0 && <View style={[styles.fill, more <= 0 && styles.end, { height: height(value) }]} />}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.months} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
          {months.map(({ month }) => (
            <Text key={month} style={[styles.label, month === shown.month && styles.labelShown]} numberOfLines={1}>
              {shortMonth(month, language)}
            </Text>
          ))}
        </View>
        {legend && (
          <View style={styles.legend}>
            {legend.map((label, index) => (
              <View key={label} style={styles.legendItem}>
                <View style={[styles.swatch, index === 1 && styles.more]} />
                <Text style={styles.legendText}>{label}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </>
  );
}

const useStyles = createStyles((colors) => ({
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.l },
  readout: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.m, marginBottom: spacing.m },
  month: { fontSize: 15, color: colors.muted },
  text: { fontSize: 15, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  lineLabel: { fontSize: 13, color: colors.muted, marginBottom: spacing.xs },
  plot: { flexDirection: 'row', height: HEIGHT, borderBottomWidth: 1, borderBottomColor: colors.border },
  line: { position: 'absolute', left: 0, right: 0, height: 1.5, flexDirection: 'row', gap: 4, overflow: 'hidden', zIndex: 1 },
  dash: { width: 6, height: 1.5, backgroundColor: colors.muted },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  column: { width: '100%', maxWidth: 24, paddingHorizontal: 2, gap: 2 },
  faded: { opacity: 0.55 },
  fill: { backgroundColor: colors.primary },
  more: { opacity: 0.4 },
  end: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  months: { flexDirection: 'row', marginTop: spacing.xs },
  label: { flex: 1, fontSize: 11, textAlign: 'center', color: colors.muted },
  labelShown: { color: colors.text, fontWeight: '600' },
  legend: { flexDirection: 'row', gap: spacing.l, marginTop: spacing.m },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  swatch: { width: 10, height: 10, borderRadius: 3, backgroundColor: colors.primary },
  legendText: { fontSize: 13, color: colors.muted },
}));
