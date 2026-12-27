import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SavingsAccount, SavingsGoal, WithId } from '../../../../schema';
import { useI18n, type Translate } from '../../../i18n';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { RowsHeader } from '../../shopping/screens/CheckRow';
import { coverage, monthlyNeed, paidFor, progressOf, restOf, targetOf } from '../ledger';
import type { SavingsView } from '../useSavings';

/** What the bar says is also there as text, so screen readers skip it. `spent` comes first, in a lighter color. */
export function Bar({ value, spent = 0, of, bad }: { value: number; spent?: number; of: number; bad?: boolean }) {
  const styles = useStyles();
  const percent = (amount: number, max: number) => Math.max(0, Math.min(max, of > 0 ? (amount / of) * 100 : 0));
  const first = percent(spent, 100);
  return (
    <View style={styles.bar} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      <View style={[styles.fill, styles.spent, { width: `${first}%` }]} />
      <View style={[styles.fill, bad && styles.fillBad, { width: `${percent(value, 100 - first)}%` }]} />
    </View>
  );
}

/** The most important number of a screen, with what it is made of. */
export function Hero({
  label,
  amount,
  bad,
  bar,
  facts,
  children,
}: {
  label: string;
  amount: string;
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

function BarRow({
  title,
  value,
  bar,
  left,
  right,
  bad,
  onPress,
}: {
  title: string;
  value: ReactNode;
  bar: ReactNode;
  left: string;
  right: string;
  bad?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.line}>
        <Text style={styles.title}>{title}</Text>
        {value}
      </View>
      {bar}
      <View style={styles.line}>
        <Text style={styles.detail}>{left}</Text>
        <Text style={[styles.detail, styles.right, bad && styles.bad]}>{right}</Text>
      </View>
    </Pressable>
  );
}

/** What comes next for a goal, in a few words. */
export function paceText(goal: WithId<SavingsGoal>, { ledger, now, whole }: SavingsView, t: Translate): string {
  const rest = restOf(ledger, goal);
  if (rest === undefined) return '';
  if (!goal.due) {
    const payments = coverage(ledger, goal);
    const next = payments.find(({ state }) => state === 'open' || state === 'partly');
    const last = payments.filter(({ state }) => state === 'covered').pop();
    if (next) return last ? t('savings.coveredUpTo', { name: last.name }) : t('savings.next', { name: next.name });
  }
  if (rest === 0) {
    if (goal.reserve) return t('savings.full');
    return paidFor(ledger, goal) >= (targetOf(ledger, goal) ?? 0) ? t('savings.allPaid') : t('savings.reached');
  }
  const need = monthlyNeed(ledger, goal, now);
  return need ? t('savings.perMonth', { amount: whole(need) }) : t('savings.toGo', { amount: whole(rest) });
}

export function GoalRow({ goal, view, onPress }: { goal: WithId<SavingsGoal>; view: SavingsView; onPress: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { ledger, whole, percent } = view;
  const saved = ledger.saved[goal.id] ?? 0;
  const spent = paidFor(ledger, goal);
  const target = targetOf(ledger, goal);
  const progress = progressOf(ledger, goal);
  return (
    <BarRow
      title={goal.name}
      value={
        progress === 100 ? (
          <Ionicons name="checkmark" size={20} color={colors.primary} accessibilityLabel={percent(100)} />
        ) : (
          <Text style={styles.value}>{progress === undefined ? whole(saved) : percent(progress)}</Text>
        )
      }
      bar={<Bar value={saved} spent={spent} of={target ?? saved + spent} />}
      left={
        target === undefined
          ? t('savings.openEnded')
          : t('savings.savedOf', { saved: whole(saved + spent), target: whole(target) })
      }
      right={paceText(goal, view, t)}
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
  const styles = useStyles();
  const { ledger, whole } = view;
  const balance = ledger.balance[account.id] ?? 0;
  const inGoals = ledger.inGoals[account.id] ?? 0;
  const free = ledger.free[account.id] ?? 0;
  return (
    <BarRow
      title={account.name}
      value={<Text style={styles.value}>{whole(balance)}</Text>}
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
  spent: { opacity: 0.45 },
  row: { gap: spacing.s, paddingHorizontal: spacing.l, paddingVertical: spacing.m },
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
