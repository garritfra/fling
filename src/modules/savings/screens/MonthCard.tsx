import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Button } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { dayText, monthName } from '../dates';
import { restOf, suggestions } from '../ledger';
import { currentMonth, monthOf } from '../outlook';
import type { SavingsView } from '../useSavings';
import { Bar } from './parts';

/** After this, the balances probably no longer fit: a month and a few days. */
const OUTDATED = 35 * 24 * 60 * 60 * 1000;

/** What there is to do: put aside what is planned for this month, and update the balances. */
export function MonthCard({ view, onShareOut, onUpdate }: { view: SavingsView; onShareOut: () => void; onUpdate: () => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { savings, openGoals, ledger, now, whole, nameOf } = view;
  const month = monthName(currentMonth(now), language);
  const { planned, left, by } = monthOf(savings, ledger, now);
  const outdated = ledger.checkedAt !== undefined && now - ledger.checkedAt > OUTDATED;
  const possible = suggestions(savings, ledger, now).reduce((sum, [, amount]) => sum + amount, 0);
  const canShare = ledger.totals.free > 0 && openGoals.some((goal) => restOf(ledger, goal) !== 0);
  const link = (title: string, label: string, onPress: () => void) => (
    <Pressable
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
    >
      <Text style={styles.linkText}>{title}</Text>
    </Pressable>
  );

  return (
    <View style={styles.card}>
      {planned > 0 && (
        <View style={styles.month}>
          <View style={styles.line}>
            <Text style={styles.title}>{month}</Text>
            {left > 0 ? (
              <Text style={styles.toGo}>{t('savings.toGo', { amount: whole(left) })}</Text>
            ) : (
              <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
            )}
          </View>
          <Bar value={planned - left} of={planned} />
          <Text style={styles.text}>
            {left > 0
              ? t('savings.setAside', { amount: whole(planned - left), total: whole(planned) })
              : t('savings.allSetAside', { amount: whole(planned) })}
          </Text>
          {left > 0 && by.length > 1 && (
            <View style={styles.people}>
              {by.map((row) => (
                <Text key={row.personId ?? ''} style={styles.text}>
                  {nameOf(row.personId)}{' '}
                  <Text style={styles.amount}>{row.left > 0 ? whole(row.left) : t('savings.done')}</Text>
                </Text>
              ))}
            </View>
          )}
          {left > 0 && possible > 0 && (
            <Button
              title={t('savings.shareOutAmount', { amount: whole(possible) })}
              variant={outdated ? 'secondary' : 'primary'}
              onPress={onShareOut}
            />
          )}
          {left > 0 && possible <= 0 && <Text style={styles.text}>{t('savings.monthNothingFree')}</Text>}
        </View>
      )}
      {canShare && !(left > 0 && possible > 0) && (
        <View style={styles.line}>
          <Text style={styles.text}>{t('savings.amountFree', { amount: whole(ledger.totals.free) })}</Text>
          {link(t('savings.shareOutShort'), t('savings.shareOut'), onShareOut)}
        </View>
      )}
      <View style={styles.line}>
        <Text style={[styles.text, outdated && styles.outdated]}>
          {ledger.checkedAt !== undefined && t('savings.balancesFrom', { date: dayText(ledger.checkedAt, now, language) })}
        </Text>
        {!outdated && link(t('savings.update'), t('savings.updateBalances'), onUpdate)}
      </View>
      {outdated && <Button title={t('savings.updateBalances')} onPress={onUpdate} />}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.s,
    marginBottom: spacing.m,
  },
  month: { gap: spacing.s, paddingVertical: spacing.s },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.m, minHeight: 32 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  toGo: { fontSize: 17, color: colors.text, fontVariant: ['tabular-nums'] },
  text: { flexShrink: 1, fontSize: 15, color: colors.muted },
  outdated: { color: colors.text, fontWeight: '600' },
  people: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.l, rowGap: spacing.xs },
  amount: { fontWeight: '600', color: colors.text },
  link: { minHeight: 44, justifyContent: 'center', paddingLeft: spacing.l },
  linkText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  pressed: { opacity: 0.6 },
}));
