import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { View } from 'react-native';
import type { PlannedPayment, SavingsGoal, SavingsLine, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Chip, Input, Row, SwitchRow } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { RowsHeader } from '../../shopping/screens/CheckRow';
import { addEntry } from '../api';
import { monthlyNeed, potOf, restOf, sourcesFor, splitAmount } from '../ledger';
import { amountText, parseAmount } from '../money';
import { useSavings } from '../useSavings';
import { Hint } from './parts';

/** Puts money into a goal (`add`) or uses it (`pay`). The app chooses the accounts, a tap on another one puts it first. */
export function MoneySheet({
  goal,
  mode,
  payment,
  onClose,
}: {
  goal: WithId<SavingsGoal>;
  mode: 'add' | 'pay';
  /** The planned payment that is paid. */
  payment?: PlannedPayment;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const view = useSavings();
  const { householdId, me, openAccounts, ledger, now, money } = view;
  const [text, setText] = useState(payment ? amountText(payment.amount, language) : '');
  const [first, setFirst] = useState<string>();
  /** Adding: the money just arrived. Paying: it already left the account when the balance was typed in. */
  const [special, setSpecial] = useState(false);

  const pays = mode === 'pay';
  const arrives = !pays && special;
  const amount = parseAmount(text);
  const available = Object.fromEntries(
    openAccounts.map(({ id }) => [id, pays ? potOf(ledger, id, goal.id) : (ledger.free[id] ?? 0)]),
  );
  const usual = sourcesFor(goal, openAccounts, ledger);
  const order = [...new Set([...(first ? [first] : []), ...usual])];
  const target = first ?? usual[0] ?? openAccounts[0]?.id;
  const { parts, missing } = arrives
    ? { parts: amount > 0 && target ? [{ accountId: target, amount }] : [], missing: 0 }
    : splitAmount(amount, order, available);
  const shown = openAccounts.filter(({ id }) => arrives || available[id] > 0);

  const rest = restOf(ledger, goal);
  const need = monthlyNeed(ledger, goal, now);
  const quick = pays
    ? []
    : [
        ...(need > 0 && (rest === undefined || rest > need) ? [{ value: need, label: t('savings.thisMonth', { amount: money(need) }) }] : []),
        ...(rest ? [{ value: rest, label: t('savings.theRest', { amount: money(rest) }) }] : []),
      ];

  const title = payment?.name ?? t(pays ? (goal.reserve ? 'savings.takeOut' : 'savings.pay') : 'savings.add');
  const verb: Parameters<typeof t>[0] = pays ? (goal.reserve ? 'savings.takeOutAmount' : 'savings.payAmount') : 'savings.addAmount';

  function save() {
    const external = pays ? !special : special;
    const lines = parts.map(
      (part): SavingsLine => ({
        accountId: part.accountId,
        goalId: goal.id,
        amount: pays ? -part.amount : part.amount,
        ...(external && { external }),
        ...(pays && !goal.reserve && { paid: true }),
        ...(payment && { paymentId: payment.id }),
      }),
    );
    const done = pays ? (goal.reserve ? 'savings.takenOut' : 'savings.paidFrom') : 'savings.addedTo';
    offerUndo(t(done, { amount: money(amount), name: goal.name }), addEntry(householdId, { lines }, me.id));
    onClose();
  }

  function detail(id: string): string {
    if (arrives) return t('savings.balanceOf', { amount: money(ledger.balance[id]) });
    return t(pays ? 'savings.amountForGoal' : 'savings.amountFree', { amount: money(available[id]) });
  }

  return (
    <Sheet
      title={title}
      subtitle={view.goalName(goal.id)}
      onClose={onClose}
      footer={
        <Button
          title={amount > 0 ? t(verb, { amount: money(amount) }) : title}
          disabled={!(amount > 0) || missing > 0 || parts.length === 0}
          onPress={save}
        />
      }
    >
      <Input
        value={text}
        onChangeText={setText}
        style={styles.amount}
        autoFocus={!payment}
        selectTextOnFocus
        keyboardType="decimal-pad"
        placeholder="0"
        accessibilityLabel={t('savings.amount')}
      />
      {quick.length > 0 && (
        <View style={styles.chips}>
          {quick.map(({ value, label }) => (
            <Chip key={label} label={label} onPress={() => setText(amountText(value, language))} />
          ))}
        </View>
      )}
      {missing > 0 && (
        <Hint bad>
          {t(pays ? 'savings.moreThanSaved' : 'savings.moreThanFreeThere', { amount: money(missing) })}
        </Hint>
      )}
      <RowsHeader title={t(arrives ? 'savings.into' : 'savings.from')} />
      <Card>
        {shown.length === 0 && <Row title={t(pays ? 'savings.nothingSaved' : 'savings.nothingFree')} />}
        {shown.map(({ id }) => {
          const part = parts.find(({ accountId }) => accountId === id);
          return (
            <Row
              key={id}
              title={view.accountName(id)}
              detail={detail(id)}
              value={part && money(part.amount)}
              leading={
                <Ionicons
                  name={part ? 'checkmark-circle' : 'ellipse-outline'}
                  size={24}
                  color={part ? colors.primary : colors.muted}
                />
              }
              accessibilityRole="checkbox"
              checked={!!part}
              onPress={() => setFirst(id)}
            />
          );
        })}
      </Card>
      <View style={styles.special}>
        <Card>
          <SwitchRow
            title={t(pays ? 'savings.alreadyInBalance' : 'savings.newMoney')}
            detail={t(pays ? 'savings.alreadyInBalanceText' : 'savings.newMoneyText')}
            value={special}
            onChange={setSpecial}
          />
        </Card>
      </View>
    </Sheet>
  );
}

const useStyles = createStyles(() => ({
  amount: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.m },
  special: { marginTop: spacing.l },
}));
