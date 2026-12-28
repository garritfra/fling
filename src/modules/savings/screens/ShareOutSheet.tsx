import { useState } from 'react';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card } from '../../../ui/components';
import { SheetFrame, SheetPage } from '../../../ui/sheets';
import { addEntry } from '../api';
import { byUrgency, restOf, shareOut, suggestions, type Amounts, type Ledger } from '../ledger';
import { amountText, parseCell } from '../money';
import { useSavings } from '../useSavings';
import { CalculatorKeys, CellRow, useCells } from './AmountCells';
import { Bar, Hint } from './parts';

export interface Sharing {
  ledger: Ledger;
  /** How much more is free than before, if balances were just typed in. */
  gain?: number;
  suggested: Amounts;
}

/** Free money for the goals that are not full yet, at any time. */
export function ShareOutSheet({ onClose }: { onClose: () => void }) {
  const { savings, ledger, now } = useSavings();
  const [sharing] = useState<Sharing>(() => ({ ledger, suggested: suggestedBy(suggestions(savings, ledger, now)) }));
  return (
    <SheetFrame onClose={onClose}>
      <ShareOutPage sharing={sharing} onClose={onClose} />
    </SheetFrame>
  );
}

export const suggestedBy = (amounts: ReturnType<typeof suggestions>): Amounts =>
  Object.fromEntries(amounts.map(([goal, amount]) => [goal.id, amount]));

export function ShareOutPage({ sharing, onClose }: { sharing: Sharing; onClose: () => void }) {
  const { t, language } = useI18n();
  const view = useSavings();
  const { householdId, me, openAccounts, openGoals, now, money } = view;
  const { ledger, gain, suggested } = sharing;
  const goals = byUrgency(openGoals, ledger).filter(({ id }) => id in suggested);
  const cells = useCells(
    Object.fromEntries(goals.map(({ id }) => [id, suggested[id] ? amountText(suggested[id], language) : ''])),
  );
  const amountOf = (id: string) => parseCell(cells.texts[id] ?? '');
  const shares = shareOut(
    goals.map((goal) => [goal, amountOf(goal.id)]),
    openAccounts,
    ledger,
    now,
  );
  const lines = shares.flatMap(({ goal, parts }) => parts.map((part) => ({ ...part, goalId: goal.id })));
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  const bad = shares.some(({ goal, missing }) => missing > 0 || !(amountOf(goal.id) >= 0));
  const { inGoals, balance, free } = ledger.totals;

  function save() {
    offerUndo(t('savings.addedToGoals', { amount: money(total) }), addEntry(householdId, { lines }, me.id));
    onClose();
  }

  function detail({ goal, parts, missing }: (typeof shares)[number]): string {
    if (!(amountOf(goal.id) >= 0)) return t('savings.notAnAmount');
    if (missing > 0) return t('savings.moreThanFree', { amount: money(missing) });
    if (parts.length > 0) {
      return t('savings.fromAccounts', { names: parts.map((part) => view.accountName(part.accountId)).join(', ') });
    }
    const rest = restOf(ledger, goal);
    return rest === undefined ? t('savings.openEnded') : t('savings.toGo', { amount: money(rest) });
  }

  return (
    <SheetPage
      title={t('savings.shareOut')}
      subtitle={
        gain === undefined
          ? t('savings.shareOutFree', { free: money(free) })
          : t('savings.shareOutText', { free: money(free), gain: money(gain) })
      }
      onClose={onClose}
      footer={
        <>
          <CalculatorKeys cells={cells} />
          <Bar value={inGoals} more={total} of={Math.max(balance, inGoals)} />
          <Hint>{t('savings.staysFree', { amount: money(free - total) })}</Hint>
          <Button title={t('savings.addAmount', { amount: money(total) })} disabled={total === 0 || bad} onPress={save} />
        </>
      }
    >
      <Card>
        {shares.map((share) => (
          <CellRow
            key={share.goal.id}
            cells={cells}
            id={share.goal.id}
            title={view.goalName(share.goal.id)}
            detail={detail(share)}
            bad={share.missing > 0 || !(amountOf(share.goal.id) >= 0)}
          />
        ))}
      </Card>
      <Hint>{t('savings.suggested')}</Hint>
    </SheetPage>
  );
}
