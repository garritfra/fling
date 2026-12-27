import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PlannedPayment, SavingsGoal, WithId } from '../../../../schema';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Centered, Row } from '../../../ui/components';
import { MenuSheet, MoreButton, type MenuAction } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { RowsAction, RowsHeader } from '../../shopping/screens/CheckRow';
import { closeGoal, deleteGoal, reopenGoal } from '../api';
import { monthText } from '../dates';
import { correction, coverage, monthlyNeed, paidFor, potOf, progressOf, restOf, targetOf, type CoveredPayment } from '../ledger';
import { useSavings, type SavingsView } from '../useSavings';
import { AmountsSheet } from './AmountsSheet';
import { GoalSheet } from './GoalSheet';
import { History } from './History';
import { MoneySheet } from './MoneySheet';
import { Bar, Hero, Hint } from './parts';
import { PaymentSheet } from './PaymentSheet';

type Open =
  | { sheet: 'add' | 'menu' | 'edit' }
  | { sheet: 'pay' | 'payment'; payment?: PlannedPayment }
  /** `focus`: the account whose amount was tapped. */
  | { sheet: 'amounts'; focus?: string };

export function GoalScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const view = useSavings();
  const goal = useLast(view.savings.goals.find((other) => other.id === id));
  if (!view.loaded) return null;
  if (!goal) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('savings.goalGone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return <GoalView key={goal.id} goal={goal} view={view} />;
}

function GoalView({ goal, view }: { goal: WithId<SavingsGoal>; view: SavingsView }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { openAccounts, ledger, money } = view;
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const openMenu = useCallback(() => setOpen({ sheet: 'menu' }), []);
  const { name } = goal;
  const options = useMemo(
    () => ({ title: name, headerRight: () => <MoreButton label={t('common.more', { name })} onPress={openMenu} /> }),
    [name, t, openMenu],
  );
  const closed = !!goal.closedAt;
  const saved = ledger.saved[goal.id] ?? 0;
  const holding = openAccounts.filter(({ id }) => potOf(ledger, id, goal.id) !== 0);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={options} />
      <ScrollView contentContainerStyle={styles.content}>
        <Progress goal={goal} view={view} />
        {goal.note && <Text style={styles.note}>{goal.note}</Text>}
        {closed ? (
          <Hint>{t('savings.goalClosed')}</Hint>
        ) : (
          <>
            <View style={styles.buttons}>
              <Button title={t('savings.add')} style={styles.button} onPress={() => setOpen({ sheet: 'add' })} />
              <Button
                title={t(goal.reserve ? 'savings.takeOut' : 'savings.pay')}
                variant="secondary"
                style={styles.button}
                disabled={saved <= 0}
                onPress={() => setOpen({ sheet: 'pay' })}
              />
            </View>

            {(!goal.reserve || !!goal.payments?.length) && (
              <Payments goal={goal} view={view} onOpen={(sheet, payment) => setOpen({ sheet, payment })} />
            )}

            <RowsHeader title={t('savings.whereItIs')}>
              {openAccounts.length > 0 && (
                <RowsAction title={t('savings.change')} onPress={() => setOpen({ sheet: 'amounts' })} />
              )}
            </RowsHeader>
            <Card>
              {holding.length === 0 && <Row title={t('savings.nothingSaved')} />}
              {holding.map(({ id }) => (
                <Row
                  key={id}
                  title={view.accountName(id)}
                  value={money(potOf(ledger, id, goal.id))}
                  trailing={<EditMark />}
                  onPress={() => setOpen({ sheet: 'amounts', focus: id })}
                />
              ))}
            </Card>
          </>
        )}
        <History title={t('savings.history')} view={view} goalId={goal.id} />
      </ScrollView>

      {open?.sheet === 'add' && <MoneySheet goal={goal} mode="add" onClose={close} />}
      {open?.sheet === 'pay' && <MoneySheet goal={goal} mode="pay" payment={open.payment} onClose={close} />}
      {open?.sheet === 'payment' && <PaymentSheet goal={goal} payment={open.payment} onClose={close} />}
      {open?.sheet === 'amounts' && <AmountsSheet goalId={goal.id} focus={open.focus} onClose={close} />}
      {open?.sheet === 'edit' && <GoalSheet goal={goal} onClose={close} />}
      {open?.sheet === 'menu' && <GoalMenu goal={goal} view={view} onOpen={setOpen} onClose={close} />}
    </SafeAreaView>
  );
}

/** The amount can be changed. */
export function EditMark() {
  const colors = useColors();
  return <Ionicons name="pencil-outline" size={18} color={colors.muted} />;
}

function Progress({ goal, view }: { goal: WithId<SavingsGoal>; view: SavingsView }) {
  const { t, language } = useI18n();
  const { ledger, now, money, percent, nameOf } = view;
  const saved = ledger.saved[goal.id] ?? 0;
  const spent = paidFor(ledger, goal);
  const target = targetOf(ledger, goal);
  const rest = restOf(ledger, goal);
  const need = monthlyNeed(ledger, goal, now);
  const progress = progressOf(ledger, goal);

  function pace(): string | undefined {
    if (rest === undefined || goal.closedAt) return undefined;
    if (rest === 0) return t(goal.reserve ? 'savings.reserveFull' : 'savings.everythingThere');
    const toGo = t('savings.toGo', { amount: money(rest) });
    if (!need) return `${toGo}.`;
    const amount = money(need);
    const how = goal.monthly
      ? t('savings.paceMonthly', { amount })
      : goal.due
        ? t('savings.paceUntil', { amount, date: monthText(goal.due, language) })
        : t('savings.pacePayments', { amount });
    return `${toGo}. ${how}`;
  }
  const text = pace();
  return (
    <Hero
      label={goal.personId ? t('savings.savedBy', { name: nameOf(goal.personId) }) : t('savings.saved')}
      amount={money(saved)}
      bar={<Bar value={saved} spent={spent} of={target ?? saved + spent} />}
      facts={[
        ...(progress === undefined ? [] : [{ label: t('savings.reachedShare'), value: percent(progress) }]),
        ...(spent > 0 ? [{ label: t('savings.entryPaid'), value: money(spent) }] : []),
        ...(target === undefined ? [] : [{ label: t('savings.target'), value: money(target) }]),
      ]}
    >
      {text && <Hint>{text}</Hint>}
    </Hero>
  );
}

function Payments({
  goal,
  view: { ledger, money },
  onOpen,
}: {
  goal: WithId<SavingsGoal>;
  view: SavingsView;
  onOpen: (sheet: 'pay' | 'payment', payment?: PlannedPayment) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const payments = coverage(ledger, goal);
  const planned = payments.reduce((sum, payment) => sum + (ledger.settled[payment.id] ?? payment.amount), 0);

  function detail({ amount, covered, due, state }: CoveredPayment): string {
    if (state === 'paid') return t('savings.paidAmount', { amount: money(covered) });
    const status =
      state === 'covered'
        ? t('savings.covered')
        : state === 'partly'
          ? t('savings.partlyCovered', { amount: money(covered) })
          : t('savings.notCovered');
    return [money(amount), due && monthText(due, language), status].filter(Boolean).join(' · ');
  }

  return (
    <>
      <RowsHeader title={t('savings.payments')} />
      <Card>
        {payments.map((payment) => {
          const { covered: _, state, ...planned } = payment;
          const done = state === 'paid';
          return (
            <View key={payment.id} style={styles.payment}>
              <View style={styles.paymentText}>
                <Row
                  title={payment.name}
                  detail={detail(payment)}
                  leading={
                    <Ionicons
                      name={done ? 'checkmark-circle' : state === 'covered' ? 'shield-checkmark-outline' : 'ellipse-outline'}
                      size={22}
                      color={state === 'covered' ? colors.primary : colors.muted}
                    />
                  }
                  onPress={() => onOpen('payment', planned)}
                />
              </View>
              {!done && (
                <Pressable
                  style={({ pressed }) => [styles.payButton, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={t('savings.payNamed', { name: payment.name })}
                  onPress={() => onOpen('pay', planned)}
                >
                  <Text style={styles.payText}>{t('savings.payShort')}</Text>
                </Pressable>
              )}
            </View>
          );
        })}
        <Row title={t('savings.addPayment')} icon="add" tone="accent" onPress={() => onOpen('payment')} />
      </Card>
      {goal.target !== undefined && planned > goal.target && (
        <Hint bad>{t('savings.paymentsExceed', { amount: money(planned - goal.target) })}</Hint>
      )}
    </>
  );
}

function GoalMenu({
  goal,
  view,
  onOpen,
  onClose,
}: {
  goal: WithId<SavingsGoal>;
  view: SavingsView;
  onOpen: (open: Open) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { householdId, me, savings, openAccounts, ledger, money } = view;
  const saved = ledger.saved[goal.id] ?? 0;
  const used = savings.entries.some((entry) => entry.lines.some((line) => line.goalId === goal.id));

  const edit: MenuAction = { title: t('savings.editGoal'), icon: 'pencil-outline', onPress: () => onOpen({ sheet: 'edit' }) };
  const reopen: MenuAction = {
    title: t('savings.reopenGoal'),
    icon: 'arrow-undo-outline',
    onPress: () => reopenGoal(householdId, goal.id),
  };
  const amounts: MenuAction = {
    title: t('savings.changeAmounts'),
    detail: t('savings.changeAmountsDetail'),
    icon: 'swap-horizontal-outline',
    onPress: () => onOpen({ sheet: 'amounts' }),
  };
  const shut: MenuAction = {
    title: t('savings.closeGoal'),
    detail: saved > 0 ? t('savings.closeGoalFrees', { amount: money(saved) }) : t('savings.closeGoalText'),
    icon: 'archive-outline',
    onPress: () => {
      const lines = openAccounts.flatMap(({ id }) => correction(ledger, id, goal.id, 0));
      offerUndo(t('savings.closed', { name: goal.name }), closeGoal(householdId, goal.id, lines, me.id));
      router.back();
    },
  };
  // Without a history, there is nothing worth keeping.
  const remove: MenuAction = {
    title: t('savings.deleteGoal'),
    icon: 'trash-outline',
    danger: true,
    onPress: () => {
      offerUndo(t('savings.deleted', { name: goal.name }), deleteGoal(householdId, goal));
      router.back();
    },
  };
  const actions = goal.closedAt ? [reopen] : [edit, amounts, used ? shut : remove];
  return <MenuSheet title={goal.name} actions={actions} onClose={onClose} />;
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  muted: { fontSize: 16, color: colors.muted },
  note: { fontSize: 16, lineHeight: 23, color: colors.text, marginBottom: spacing.m },
  buttons: { flexDirection: 'row', gap: spacing.s },
  button: { flex: 1 },
  payment: { flexDirection: 'row', alignItems: 'center' },
  paymentText: { flex: 1 },
  payButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.l },
  payText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  pressed: { opacity: 0.6 },
}));
