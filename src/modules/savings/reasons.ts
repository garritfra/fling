import type { SavingsGoal, SavingsLine, WithId } from '../../../schema';
import { potOf, type Amounts, type Ledger } from './ledger';

/** Why an account has less than before. */
export type Reason =
  | { kind: 'free' }
  /** Nothing is guessed: the overview shows what is missing until it is settled. */
  | { kind: 'later' }
  | { kind: 'goal'; goalId: string }
  /** Transferred to another account, still for the same goal. */
  | { kind: 'moved'; goalId: string; accountId: string };

export const reasonKey = (reason: Reason): string => Object.values(reason).join(':');

/** Only what has enough money for it. `rises`: how much more other accounts have in the same update. */
export function reasonsFor(ledger: Ledger, accountId: string, amount: number, goalIds: string[], rises: Amounts): Reason[] {
  const free = ledger.free[accountId] >= amount;
  const holding = goalIds.filter((goalId) => potOf(ledger, accountId, goalId) >= amount);
  const targets = Object.keys(rises).filter((id) => id !== accountId && rises[id] >= amount);
  return [
    ...(free ? [{ kind: 'free' } as const] : []),
    ...holding.map((goalId) => ({ kind: 'goal', goalId }) as const),
    ...holding.flatMap((goalId) => targets.map((target) => ({ kind: 'moved', goalId, accountId: target }) as const)),
    ...(free ? [] : [{ kind: 'later' } as const]),
  ];
}

/** The balance is typed in separately, so none of this is `external`. */
export function reasonLines(reason: Reason, accountId: string, amount: number, goals: WithId<SavingsGoal>[]): SavingsLine[] {
  switch (reason.kind) {
    case 'goal': {
      const reserve = goals.find((goal) => goal.id === reason.goalId)?.reserve;
      return [{ accountId, goalId: reason.goalId, amount: -amount, ...(!reserve && { paid: true }) }];
    }
    case 'moved':
      return [
        { accountId, goalId: reason.goalId, amount: -amount },
        { accountId: reason.accountId, goalId: reason.goalId, amount },
      ];
    default:
      return [];
  }
}
