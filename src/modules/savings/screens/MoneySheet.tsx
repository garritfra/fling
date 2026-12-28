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
import { monthPlan, paidFor, partsOf, potOf, progressOf, restOf, shareOut, sourcesFor, splitAmount, targetOf } from '../ledger';
import { amountText, parseAmount } from '../money';
import { useSavings, type SavingsView } from '../useSavings';
import { Bar, Hint } from './parts';

/** Puts money into a goal (`add`) or uses it (`pay`). The app chooses the accounts, a tap on another one puts it first. */
export function MoneySheet({
  goal,
  mode,
  payment,
  personId,
  onClose,
}: {
  goal: WithId<SavingsGoal>;
  mode: 'add' | 'pay';
  /** The planned payment that is paid. */
  payment?: PlannedPayment;
  /** Of a split goal: whose part it is at first. Otherwise one's own. */
  personId?: string;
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
  // A split goal: money for one person's part comes from their accounts and counts for them.
  const parts = pays ? [] : partsOf(ledger, goal, now);
  const [person, setPerson] = useState(personId ?? (parts.some((part) => part.personId === me.id) ? me.id : undefined));
  const mine = parts.find((part) => part.personId === person);
  const usual = sourcesFor(goal, openAccounts, ledger, mine?.personId);
  const order = [...new Set([...(first ? [first] : []), ...usual])];
  const target = first ?? usual[0] ?? openAccounts[0]?.id;

  function sources() {
    if (arrives) return { parts: amount > 0 && target ? [{ accountId: target, amount }] : [], missing: 0 };
    // Everybody's part from their own accounts, unless one was chosen.
    if (parts.length > 0 && !mine && !first) return shareOut([[goal, amount]], openAccounts, ledger, now)[0];
    return splitAmount(amount, order, available);
  }
  const { parts: used, missing } = sources();
  const shown = openAccounts.filter(({ id }) => arrives || available[id] > 0);

  const rest = restOf(ledger, goal);
  const partRest = mine?.target === undefined ? rest : Math.min(rest ?? 0, Math.max(0, mine.target - mine.given));
  const left = mine ? mine.left : monthPlan(ledger, goal, now).left;
  const quick = pays
    ? []
    : [
        ...(left > 0 && (partRest === undefined || partRest > left)
          ? [{ value: left, label: t('savings.thisMonth', { amount: money(left) }) }]
          : []),
        ...(partRest ? [{ value: partRest, label: t('savings.theRest', { amount: money(partRest) }) }] : []),
      ];

  const title = payment?.name ?? t(pays ? (goal.reserve ? 'savings.takeOut' : 'savings.pay') : 'savings.add');
  const verb: Parameters<typeof t>[0] = pays ? (goal.reserve ? 'savings.takeOutAmount' : 'savings.payAmount') : 'savings.addAmount';

  function save() {
    const external = pays ? !special : special;
    const ownerOf = (id: string) => openAccounts.find((account) => account.id === id)?.personId;
    const lines = used.map(
      (part): SavingsLine => ({
        accountId: part.accountId,
        goalId: goal.id,
        amount: pays ? -part.amount : part.amount,
        ...(external && { external }),
        ...(pays && !goal.reserve && { paid: true }),
        ...(payment && { paymentId: payment.id }),
        ...(mine && mine.personId !== ownerOf(part.accountId) && { personId: mine.personId }),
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
          disabled={!(amount > 0) || missing > 0 || used.length === 0}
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
      {parts.length > 0 && (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('savings.whosePart')}>
          {[...parts.map((part) => part.personId), undefined].map((id) => (
            <Chip
              key={id ?? ''}
              radio
              label={id ? t('savings.partOf', { name: view.nameOf(id) }) : t(parts.length === 2 ? 'savings.both' : 'savings.everyone')}
              selected={person === id}
              onPress={() => {
                setPerson(id);
                setFirst(undefined);
              }}
            />
          ))}
        </View>
      )}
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
      {!pays && !(missing > 0) && <Preview goal={goal} view={view} more={amount > 0 ? amount : 0} />}
      <RowsHeader title={t(arrives ? 'savings.into' : 'savings.from')} />
      <Card>
        {shown.length === 0 && <Row title={t(pays ? 'savings.nothingSaved' : 'savings.nothingFree')} />}
        {shown.map(({ id }) => {
          const part = used.find(({ accountId }) => accountId === id);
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

/** What the amount does to the goal, before it is saved. */
function Preview({ goal, view, more }: { goal: WithId<SavingsGoal>; view: SavingsView; more: number }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { ledger, money, percent } = view;
  const target = targetOf(ledger, goal);
  if (!target) return null;
  const saved = ledger.saved[goal.id] ?? 0;
  const spent = paidFor(ledger, goal);
  const before = progressOf(ledger, goal) ?? 0;
  const after = Math.min(100, Math.floor(((saved + spent + more) / target) * 100));
  const rest = target - saved - spent - more;
  return (
    <View style={styles.preview}>
      <Bar value={saved} spent={spent} more={more} of={target} />
      <Hint>
        {[
          after > before ? t('savings.fromTo', { from: percent(before), to: percent(after) }) : percent(before),
          rest > 0
            ? t('savings.toGo', { amount: money(rest) })
            : rest === 0
              ? t('savings.completesIt')
              : t('savings.moreThanTarget', { amount: money(-rest) }),
        ].join(' · ')}
      </Hint>
    </View>
  );
}

const useStyles = createStyles(() => ({
  preview: { marginTop: spacing.l },
  amount: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.m },
  special: { marginTop: spacing.l },
}));
