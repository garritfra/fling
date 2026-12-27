import { useState } from 'react';
import type { SavingsEntry, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card } from '../../../ui/components';
import { confirmDiscard } from '../../../ui/confirm';
import { SheetFrame, SheetPage } from '../../../ui/sheets';
import { addEntry } from '../api';
import { dayText } from '../dates';
import { computeLedger, suggestions } from '../ledger';
import { amountText, parseAmount } from '../money';
import { reasonLines, reasonsFor, type Reason } from '../reasons';
import { byOwner, useSavings } from '../useSavings';
import { CalculatorKeys, CellRow, useCells } from './AmountCells';
import { Group, Hint } from './parts';
import { ReasonRows } from './ReasonRows';
import { ShareOutPage, suggestedBy, type Sharing } from './ShareOutSheet';

/**
 * What to do once a month: type in the balances, say where money went that is no longer there, and share out what is new.
 * The balances are saved before the last step, so that closing it only leaves the new money free.
 */
export function UpdateSheet({ onClose }: { onClose: () => void }) {
  const { t, language } = useI18n();
  const view = useSavings();
  const { householdId, me, savings, openAccounts, openGoals, ledger, now, money, change } = view;
  const [step, setStep] = useState<'balances' | 'reasons' | Sharing>('balances');
  const [chosen, setChosen] = useState<Record<string, Reason>>({});
  /** As they were when the sheet opened, in case someone else is updating them, too. */
  const [before] = useState(ledger.balance);
  const cells = useCells(Object.fromEntries(openAccounts.map(({ id }) => [id, amountText(ledger.balance[id], language)])));

  if (typeof step === 'object') {
    return (
      <SheetFrame onClose={onClose}>
        <ShareOutPage sharing={step} onClose={onClose} />
      </SheetFrame>
    );
  }

  const typed = (id: string) => parseAmount(cells.texts[id] ?? '');
  const changeOf = (id: string) => (cells.isChanged(id) ? typed(id) - (before[id] ?? 0) : 0);
  const readable = openAccounts.every(({ id }) => !isNaN(typed(id)));
  const changed = openAccounts.filter(({ id }) => changeOf(id) !== 0);
  const less = changed.filter(({ id }) => changeOf(id) < 0);
  const rises = Object.fromEntries(changed.filter(({ id }) => changeOf(id) > 0).map(({ id }) => [id, changeOf(id)]));

  const goalIds = openGoals.map((goal) => goal.id);
  const reasons = (id: string) => reasonsFor(ledger, id, -changeOf(id), goalIds, rises);
  // One of the two is always there. Nothing else is guessed.
  const reasonOf = (id: string) => chosen[id] ?? reasons(id).find(({ kind }) => kind === 'free' || kind === 'later')!;

  function save() {
    // If nothing has changed, this records that all of them were checked.
    const saved = changed.length > 0 ? changed : openAccounts;
    const entry = {
      lines: less.flatMap(({ id }) => reasonLines(reasonOf(id), id, -changeOf(id), openGoals)),
      balances: Object.fromEntries(saved.map(({ id }) => [id, typed(id)])),
    };
    offerUndo(t('savings.balancesUpdated'), addEntry(householdId, entry, me.id));

    // Computed here, because the stored entry only arrives a moment later.
    const added: WithId<SavingsEntry> = { ...entry, id: 'new', at: { toMillis: () => Date.now() }, createdBy: me.id };
    const after = { ...savings, entries: [...savings.entries, added] };
    const next = computeLedger(after, now);
    const gain = next.totals.free - ledger.totals.free;
    const suggested = suggestions(after, next, now);
    if (gain > 0 && suggested.length > 0) {
      setStep({ ledger: next, gain, suggested: suggestedBy(suggested) });
    } else {
      onClose();
    }
  }

  const close = () => (cells.changed ? confirmDiscard(onClose) : onClose());
  const back = step === 'reasons' ? () => setStep('balances') : undefined;
  return (
    <SheetFrame onBack={back} onClose={close}>
      {step === 'reasons' ? (
        <SheetPage
          title={t('savings.whereItWent')}
          onBack={back}
          onClose={close}
          footer={<Button title={t('savings.saveBalances')} onPress={save} />}
        >
          {less.map(({ id }) => {
            const label = t('savings.lessIn', { name: view.accountName(id), amount: money(-changeOf(id)) });
            return (
              <Group key={id} title={label}>
                <ReasonRows
                  label={label}
                  view={view}
                  reasons={reasons(id)}
                  free={ledger.free[id] + changeOf(id)}
                  value={reasonOf(id)}
                  onChange={(reason) => setChosen({ ...chosen, [id]: reason })}
                />
              </Group>
            );
          })}
        </SheetPage>
      ) : (
        <SheetPage
          title={t('savings.updateBalances')}
          subtitle={
            ledger.checkedAt ? t('savings.updateText', { date: dayText(ledger.checkedAt, now, language) }) : undefined
          }
          onClose={close}
          footer={
            <>
              <CalculatorKeys cells={cells} />
              <Button
                title={t(less.length > 0 ? 'common.next' : changed.length > 0 ? 'savings.saveBalances' : 'savings.stillCorrect')}
                disabled={!readable}
                onPress={() => (less.length > 0 ? setStep('reasons') : save())}
              />
            </>
          }
        >
          {byOwner(openAccounts, view).map((group) => (
            <Group key={group.key} title={group.title}>
              <Card>
                {group.things.map(({ id, name }) => {
                  const bad = isNaN(typed(id));
                  return (
                    <CellRow
                      key={id}
                      cells={cells}
                      id={id}
                      title={name}
                      label={view.accountName(id)}
                      detail={
                        bad ? t('savings.notAnAmount') : changeOf(id) === 0 ? t('savings.asBefore') : change(changeOf(id))
                      }
                      bad={bad}
                    />
                  );
                })}
              </Card>
            </Group>
          ))}
          <Hint>{t('savings.canCalculate')}</Hint>
        </SheetPage>
      )}
    </SheetFrame>
  );
}
