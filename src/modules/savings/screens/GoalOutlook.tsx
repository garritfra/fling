import { useMemo } from 'react';
import type { SavingsGoal, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Card } from '../../../ui/components';
import { RowsAction, RowsHeader } from '../../shopping/screens/CheckRow';
import { monthName, monthText } from '../dates';
import { monthPlan, monthlyNeed, partsOf, restOf, targetOf } from '../ledger';
import { currentMonth, forecast, reachedIn, timeline } from '../outlook';
import { sharesOf } from '../shares';
import type { SavingsView } from '../useSavings';
import { MonthChart } from './MonthChart';
import { Bar, BarRow, Hint } from './parts';
import { shareText } from './shareTexts';

/** What is still missing, what that means per month, and whether it works out if it goes on like this. */
export function GoalPace({ goal, view }: { goal: WithId<SavingsGoal>; view: SavingsView }) {
  const { t, language } = useI18n();
  const { savings, ledger, now, money, whole } = view;
  const rest = restOf(ledger, goal);
  if (rest === undefined || goal.closedAt) return null;
  if (rest === 0) return <Hint>{t(goal.reserve ? 'savings.reserveFull' : 'savings.everythingThere')}</Hint>;

  const need = monthlyNeed(ledger, goal, now);
  const amount = money(need);
  const ahead = forecast(savings, ledger, goal, now);
  const texts = [t('savings.toGo', { amount: money(rest) })];
  if (goal.monthly) {
    texts.push(t('savings.paceMonthly', { amount }));
    const month = reachedIn(rest, goal.monthly, now, monthPlan(ledger, goal, now).left === 0);
    if (month) texts.push(t('savings.thereIn', { date: monthText(month, language) }));
  } else if (need) {
    texts.push(goal.due ? t('savings.paceUntil', { amount, date: monthText(goal.due, language) }) : t('savings.pacePayments', { amount }));
    if (goal.due && ahead) {
      const values = { amount: whole(ahead.monthly), date: monthText(ahead.month, language) };
      // In between, it just about works out, which would only sound like a contradiction.
      if (ahead.monthly >= need) texts.push(t('savings.onTrack', values));
      else if (ahead.month > goal.due) texts.push(t('savings.tooSlow', values));
    }
  } else if (ahead) {
    texts.push(t('savings.aheadIn', { amount: whole(ahead.monthly), date: monthText(ahead.month, language) }));
  }
  return <Hint>{texts.map((text) => text.replace(/\.$/, '')).join('. ')}.</Hint>;
}

/** Who saves how much of a split goal. A tap adds money for that person. */
export function GoalParts({
  goal,
  view,
  onAdd,
  onChange,
}: {
  goal: WithId<SavingsGoal>;
  view: SavingsView;
  onAdd: (personId: string) => void;
  onChange: () => void;
}) {
  const { t, language } = useI18n();
  const { ledger, now, whole, nameOf } = view;
  const shares = sharesOf(goal);
  if (!shares) return null;
  const month = monthName(currentMonth(now), language);
  return (
    <>
      <RowsHeader title={t('savings.parts')}>
        <RowsAction title={t('savings.changeRatio')} onPress={onChange} />
      </RowsHeader>
      <Card>
        {partsOf(ledger, goal, now).map(({ personId, given, target, planned, left }) => (
          <BarRow
            key={personId}
            title={nameOf(personId)}
            value={shareText(shares, personId, view)}
            bar={<Bar value={given} of={target ?? (targetOf(ledger, goal) || given)} />}
            left={
              target === undefined
                ? t('savings.savedAmount', { amount: whole(given) })
                : t('savings.savedOf', { saved: whole(given), target: whole(target) })
            }
            right={
              target !== undefined && given > target
                ? t('savings.overPart', { amount: whole(given - target) })
                : left > 0
                  ? t('savings.stillInMonth', { amount: whole(left), month })
                  : planned > 0
                    ? t('savings.monthDone', { month })
                    : ''
            }
            onPress={() => onAdd(personId)}
          />
        ))}
      </Card>
    </>
  );
}

/** How a goal grew. What was paid stays part of it. */
export function GoalMonths({ goal, view }: { goal: WithId<SavingsGoal>; view: SavingsView }) {
  const { t } = useI18n();
  const { savings, ledger, now, whole, change } = view;
  const months = useMemo(() => timeline(savings, now), [savings, now]);
  const amounts = months.map(({ reached }) => reached[goal.id] ?? 0);
  const first = amounts.findIndex((amount) => amount > 0);
  const target = targetOf(ledger, goal);
  if (first < 0) return null;
  return (
    <MonthChart
      title={t('savings.months')}
      months={months.slice(first).map(({ month }, index) => {
        const amount = amounts[first + index];
        const more = Math.round((amount - (amounts[first + index - 1] ?? 0)) / 100) * 100;
        return { month, value: amount, text: more && first + index > 0 ? `${whole(amount)} (${change(more)})` : whole(amount) };
      })}
      target={target ? { amount: target, label: `${t('savings.target')} ${whole(target)}` } : undefined}
    />
  );
}
