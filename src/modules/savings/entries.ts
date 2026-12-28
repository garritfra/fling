import type { SavingsEntry, SavingsGoal, SavingsLine, WithId } from '../../../schema';
import { byTime, computeLedger, isOverdrawn, type Savings } from './ledger';

/** What an entry is called in the history. Derived from what it did, so that it still fits after changing it. */
export type EntryKind = 'balances' | 'paid' | 'added' | 'taken' | 'freed' | 'changed';

export function entryKind({ lines, balances }: SavingsEntry, goals: WithId<SavingsGoal>[]): EntryKind {
  if (balances) return 'balances';
  if (lines.some((line) => line.paid)) return 'paid';
  if (lines.every((line) => line.amount > 0)) return 'added';
  if (lines.some((line) => line.amount > 0)) return 'changed';
  // Money that is used up leaves a reserve, everything else becomes free.
  const reserve = goals.some((goal) => goal.reserve && goal.id === lines[0]?.goalId);
  return lines.some((line) => line.external) || reserve ? 'taken' : 'freed';
}

/** The latest first. `matches`: only what happened to one goal or account. */
export function history(entries: WithId<SavingsEntry>[], matches: (entry: SavingsEntry) => boolean = () => true) {
  return entries.filter(matches).sort((a, b) => byTime(b, a));
}

export const total = (lines: SavingsLine[]): number => lines.reduce((all, line) => all + line.amount, 0);

/**
 * An entry with other amounts. `amounts`: one per line, without a sign, because an entry cannot turn into its opposite. A
 * line with 0 is dropped.
 */
export function withAmounts<T extends SavingsEntry>(entry: T, amounts: number[], balances: SavingsEntry['balances']): T {
  const lines = entry.lines
    .map((line, index) => ({ ...line, amount: Math.sign(line.amount) * amounts[index] }))
    .filter((line) => line.amount !== 0);
  return { ...entry, lines, ...(balances && { balances }) };
}

/**
 * Whether an entry can be changed (`undefined`: deleted) without taking away money that was used later, e.g. for a
 * payment. What is already wrong does not block anything.
 */
export function canReplace(savings: Savings, id: string, changed: WithId<SavingsEntry> | undefined): boolean {
  if (isOverdrawn(computeLedger(savings, 0))) return true;
  const entries = savings.entries.flatMap((entry) => (entry.id !== id ? [entry] : changed ? [changed] : []));
  return !isOverdrawn(computeLedger({ ...savings, entries }, 0));
}
