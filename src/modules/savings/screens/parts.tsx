import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import type { SavingsAccount, SavingsGoal, WithId } from '../../../../schema';
import { useI18n, type Translate } from '../../../i18n';
import type { Language } from '../../../i18n/core';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { RowsHeader } from '../../shopping/screens/CheckRow';
import { monthName, monthText } from '../dates';
import { coverage, monthPlan, paidFor, progressOf, restOf, targetOf } from '../ledger';
import { currentMonth, forecast } from '../outlook';
import type { SavingsView } from '../useSavings';
import { GoalIcon } from './GoalIcon';

/**
 * What the bar says is also there as text, so screen readers skip it. `spent` comes first and `more` last, what is about to
 * be added, both in a lighter color. Changes are animated, so that it is visible what an amount did.
 */
export function Bar({
  value,
  spent = 0,
  more = 0,
  of,
  bad,
}: {
  value: number;
  spent?: number;
  more?: number;
  of: number;
  bad?: boolean;
}) {
  const styles = useStyles();
  const still = useReducedMotion();
  const percent = (amount: number, max: number) => Math.max(0, Math.min(max, of > 0 ? (amount / of) * 100 : 0));
  const first = percent(spent, 100);
  const second = percent(value, 100 - first);
  const width = (share: number) => ({
    width: `${share}%` as const,
    ...(!still && { transitionProperty: 'width' as const, transitionDuration: 500, transitionTimingFunction: 'ease-out' as const }),
  });
  return (
    <View style={styles.bar} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      <Animated.View style={[styles.fill, styles.light, width(first)]} />
      <Animated.View style={[styles.fill, bad && styles.fillBad, width(second)]} />
      <Animated.View style={[styles.fill, styles.light, width(percent(more, 100 - first - second))]} />
    </View>
  );
}

/** The most important number of a screen, with what it is made of. */
export function Hero({
  label,
  amount,
  detail,
  bad,
  bar,
  facts,
  children,
}: {
  label: string;
  amount: string;
  /** What the amount consists of. */
  detail?: ReactNode;
  bad?: boolean;
  bar: ReactNode;
  facts: { label: string; value: string; bad?: boolean }[];
  children?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.big, bad && styles.bad]}>{amount}</Text>
      {detail}
      {bar}
      <View style={styles.facts}>
        {facts.map((fact) => (
          <Text key={fact.label} style={styles.muted}>
            {fact.label} <Text style={[styles.fact, fact.bad && styles.bad]}>{fact.value}</Text>
          </Text>
        ))}
      </View>
      {children}
    </View>
  );
}

export function BarRow({
  icon,
  title,
  value,
  bar,
  left,
  right,
  bad,
  onPress,
}: {
  icon?: ReactNode;
  title: string;
  value: ReactNode;
  /** Without it, the row only has one line. */
  bar?: ReactNode;
  left?: string;
  right?: string;
  bad?: boolean;
  onPress?: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole={onPress && 'button'}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !bar && styles.rowShort, pressed && styles.pressed]}
    >
      {icon}
      <View style={styles.rowContent}>
        <View style={styles.line}>
          <Text style={styles.title}>{title}</Text>
          {typeof value === 'string' ? <Text style={styles.value}>{value}</Text> : value}
        </View>
        {bar}
        {bar && (
          <View style={styles.line}>
            <Text style={styles.detail}>{left}</Text>
            <Text style={[styles.detail, styles.right, bad && styles.bad]}>{right}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** What comes next for a goal, in a few words: what is to do this month, otherwise when it will be reached. */
function nextText(goal: WithId<SavingsGoal>, view: SavingsView, t: Translate, language: Language): string {
  const { savings, ledger, now, whole } = view;
  const rest = restOf(ledger, goal);
  if (rest === 0) return paidFor(ledger, goal) >= (targetOf(ledger, goal) ?? 0) ? t('savings.allPaid') : '';
  const { planned, left } = monthPlan(ledger, goal, now);
  const month = monthName(currentMonth(now), language);
  if (left > 0) return t('savings.stillInMonth', { amount: whole(left), month });
  if (planned > 0) return t('savings.monthDone', { month });
  if (rest === undefined) return '';
  const covered = coverage(ledger, goal).filter(({ state }) => state === 'covered').pop();
  if (covered) return t('savings.coveredUpTo', { name: covered.name });
  const ahead = forecast(savings, ledger, goal, now);
  return ahead ? t('savings.probably', { date: monthText(ahead.month, language) }) : t('savings.toGo', { amount: whole(rest) });
}

/** Goals that are full only take one line, so that what is still open stands out. */
export function GoalRow({ goal, view, onPress }: { goal: WithId<SavingsGoal>; view: SavingsView; onPress: () => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { ledger, whole, percent } = view;
  const saved = ledger.saved[goal.id] ?? 0;
  const spent = paidFor(ledger, goal);
  const target = targetOf(ledger, goal);
  const progress = progressOf(ledger, goal);
  const icon = <GoalIcon goal={goal} />;
  const next = nextText(goal, view, t, language);
  if (progress === 100) {
    return (
      <BarRow
        icon={icon}
        title={goal.name}
        value={
          <View style={styles.reached}>
            <Text style={styles.value}>{saved > 0 ? whole(saved) : next}</Text>
            <Ionicons name="checkmark-circle" size={22} color={colors.primary} accessibilityLabel={t('savings.reached')} />
          </View>
        }
        onPress={onPress}
      />
    );
  }
  return (
    <BarRow
      icon={icon}
      title={goal.name}
      value={progress === undefined ? whole(saved) : percent(progress)}
      bar={<Bar value={saved} spent={spent} of={target ?? saved + spent} />}
      left={
        target === undefined
          ? t('savings.openEnded')
          : t('savings.savedOf', { saved: whole(saved + spent), target: whole(target) })
      }
      right={next}
      onPress={onPress}
    />
  );
}

export function AccountRow({
  account,
  view,
  onPress,
}: {
  account: WithId<SavingsAccount>;
  view: SavingsView;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const { ledger, whole } = view;
  const balance = ledger.balance[account.id] ?? 0;
  const inGoals = ledger.inGoals[account.id] ?? 0;
  const free = ledger.free[account.id] ?? 0;
  return (
    <BarRow
      title={account.name}
      value={whole(balance)}
      bar={<Bar value={inGoals} of={Math.max(balance, inGoals)} bad={free < 0} />}
      left={t('savings.amountInGoals', { amount: whole(inGoals) })}
      right={free < 0 ? t('savings.amountMissing', { amount: whole(-free) }) : t('savings.amountFree', { amount: whole(free) })}
      bad={free < 0}
      onPress={onPress}
    />
  );
}

/** An account whose goals need more than there is. */
export function Shortfall({ title, text, onPress }: { title: string; text: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.shortfall, pressed && styles.pressed]}
    >
      <Ionicons name="alert-circle-outline" size={24} color={colors.danger} />
      <View style={styles.shortfallText}>
        <Text style={[styles.title, styles.bad]}>{title}</Text>
        <Text style={styles.detail}>{text}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

/** A part of a list, set apart from the one before. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={!title && styles.untitled}>
      {title && <RowsHeader title={title} />}
      {children}
    </View>
  );
}

/** Short explanation below a field or card. */
export function Hint({ children, bad }: { children: ReactNode; bad?: boolean }) {
  const styles = useStyles();
  return (
    <Text style={[styles.hint, bad && styles.bad]} accessibilityLiveRegion={bad ? 'polite' : 'none'}>
      {children}
    </Text>
  );
}

/** The name of a field in a form. */
export function FieldLabel({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.fieldLabel}>{children}</Text>;
}

const useStyles = createStyles((colors) => ({
  hero: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.l, marginBottom: spacing.m },
  label: { fontSize: 15, color: colors.muted },
  big: { fontSize: 34, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'], marginBottom: spacing.s },
  facts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.l, marginTop: spacing.s },
  fact: { fontWeight: '600', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  bad: { color: colors.danger },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.border },
  fill: { height: 8, backgroundColor: colors.primary },
  fillBad: { backgroundColor: colors.danger },
  light: { opacity: 0.45 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
  },
  rowShort: { paddingVertical: spacing.s },
  rowContent: { flex: 1, gap: spacing.s },
  reached: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  pressed: { opacity: 0.5 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
  title: { flexShrink: 1, fontSize: 17, color: colors.text },
  value: { fontSize: 17, color: colors.text, fontVariant: ['tabular-nums'] },
  detail: { flexShrink: 1, fontSize: 13, color: colors.muted },
  right: { textAlign: 'right' },
  shortfall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
    marginBottom: spacing.m,
  },
  shortfallText: { flex: 1 },
  untitled: { marginTop: spacing.l },
  hint: { fontSize: 14, color: colors.muted, marginTop: spacing.s },
  fieldLabel: { fontSize: 15, color: colors.muted, marginTop: spacing.l, marginBottom: spacing.xs },
}));
