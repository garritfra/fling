import type { SavingsLine } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { addEntry } from '../api';
import { correction, potOf, sourcesFor } from '../ledger';
import { amountText, parseCell } from '../money';
import { useSavings } from '../useSavings';
import { CalculatorKeys, CellRow, useCells } from './AmountCells';
import { Hint } from './parts';

/**
 * Who has how much, to be typed over like in a spreadsheet: one goal in all accounts, or one account with all goals.
 * This also moves money: less in one field, more in another.
 */
export function AmountsSheet({
  goalId,
  accountId,
  focus,
  onClose,
}: ({ goalId: string; accountId?: undefined } | { accountId: string; goalId?: undefined }) & {
  /** The id of the row that was tapped. */
  focus?: string;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const view = useSavings();
  const { householdId, me, savings, openAccounts, openGoals, ledger, money } = view;

  const goal = savings.goals.find(({ id }) => id === goalId);
  const own = goal ? sourcesFor(goal, openAccounts, ledger) : [];
  /** Where the goal usually gets its money from comes first. */
  const ids = goalId ? [...new Set([...own, ...openAccounts.map(({ id }) => id)])] : openGoals.map(({ id }) => id);
  const pairOf = (id: string) => ({ accountId: accountId ?? id, goalId: goalId ?? id });
  const before = (id: string) => potOf(ledger, pairOf(id).accountId, pairOf(id).goalId);
  const cells = useCells(
    Object.fromEntries(ids.map((id) => [id, before(id) ? amountText(before(id), language) : ''])),
  );

  // What was not touched stays as it is, also if someone else changes it meanwhile.
  const amounts = Object.fromEntries(ids.map((id) => [id, cells.isChanged(id) ? parseCell(cells.texts[id]) : before(id)]));
  const isAmount = (id: string) => amounts[id] >= 0 || !cells.isChanged(id);
  const readable = ids.every(isAmount);
  const lines: SavingsLine[] = readable
    ? ids.flatMap((id) => correction(ledger, pairOf(id).accountId, pairOf(id).goalId, amounts[id]))
    : [];
  const added = (id: string) => (isAmount(id) ? amounts[id] - before(id) : 0);
  const totalAdded = ids.reduce((sum, id) => sum + added(id), 0);

  /** What would be free in an account. More may only go into goals if it is there. */
  const freeIn = (id: string) => ledger.free[id] - (accountId ? totalAdded : added(id));
  const tooMuch = (id: string) => freeIn(id) < 0 && (accountId ? totalAdded : added(id)) > 0;
  const exceeded = accountId ? tooMuch(accountId) : ids.some(tooMuch);

  function rowDetail(id: string): string | undefined {
    if (!isAmount(id)) return t('savings.notAnAmount');
    if (accountId) return undefined;
    return tooMuch(id)
      ? t('savings.moreThanFree', { amount: money(-freeIn(id)) })
      : t('savings.amountFree', { amount: money(Math.max(0, freeIn(id))) });
  }

  function save() {
    offerUndo(t('savings.amountsChanged'), addEntry(householdId, { lines }, me.id));
    onClose();
  }

  return (
    <Sheet
      title={t('savings.changeAmounts')}
      subtitle={goalId ? view.goalName(goalId) : view.accountName(accountId!)}
      unsaved={cells.changed}
      onClose={onClose}
      footer={
        <>
          <CalculatorKeys cells={cells} />
          {accountId ? (
            <Hint bad={exceeded}>
              {freeIn(accountId) < 0
                ? t('savings.amountMissing', { amount: money(-freeIn(accountId)) })
                : t('savings.staysFree', { amount: money(freeIn(accountId)) })}
            </Hint>
          ) : (
            <Hint>
              {t('savings.inTotal', { amount: money((ledger.saved[goalId!] ?? 0) + totalAdded) })}
              {totalAdded !== 0 && ` (${view.change(totalAdded)})`}
            </Hint>
          )}
          <Button title={t('common.save')} disabled={lines.length === 0 || exceeded} onPress={save} />
        </>
      }
    >
      <Card>
        {ids.map((id) => (
          <CellRow
            key={id}
            cells={cells}
            id={id}
            title={goalId ? view.accountName(id) : view.goalName(id)}
            detail={rowDetail(id)}
            bad={!isAmount(id) || (!accountId && tooMuch(id))}
            autoFocus={id === focus}
          />
        ))}
      </Card>
      <Hint>{t('savings.changeAmountsText')}</Hint>
    </Sheet>
  );
}
