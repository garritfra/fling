import type { PlannedPayment, SavingsAccount, SavingsEntry, SavingsGoal, SavingsLine, WithId } from '../../../schema';

/**
 * The rules of the module: every euro in an account belongs to exactly one goal, or it is free. Everything here is
 * computed from the entries, nothing of it is stored.
 */

/** Cents by the id of an account or a goal. */
export type Amounts = Record<string, number>;

export interface Ledger {
  /** Only open accounts. */
  balance: Amounts;
  /** accountId -> goalId -> how much of the account is for the goal. */
  pots: Record<string, Amounts>;
  /** By account. */
  inGoals: Amounts;
  /** By account. Negative: the goals need more than there is. */
  free: Amounts;
  /** By goal: what is there. */
  saved: Amounts;
  /** By goal: what was already spent on it. */
  paid: Amounts;
  /** By the id of the planned payment. */
  settled: Amounts;
  /** By goal: added since the start of the month. */
  added: Amounts;
  /** When balances were last typed in. */
  checkedAt?: number;
  totals: { balance: number; inGoals: number; free: number };
}

export interface Savings {
  accounts: WithId<SavingsAccount>[];
  goals: WithId<SavingsGoal>[];
  entries: WithId<SavingsEntry>[];
}

export const sum = (amounts: Amounts): number => Object.values(amounts).reduce((total, amount) => total + amount, 0);

export function byTime(a: WithId<SavingsEntry>, b: WithId<SavingsEntry>): number {
  return a.at.toMillis() - b.at.toMillis() || (a.id < b.id ? -1 : 1);
}

/** `now`: decides which month it is. */
export function computeLedger({ accounts, goals, entries }: Savings, now: number): Ledger {
  const balance: Amounts = {};
  const pots: Record<string, Amounts> = {};
  const [paid, settled, added]: Amounts[] = [{}, {}, {}];
  const open = new Set(goals.filter((goal) => !goal.closedAt).map((goal) => goal.id));
  const month = new Date(now);
  const monthStart = new Date(month.getFullYear(), month.getMonth()).getTime();
  let checkedAt: number | undefined;

  for (const account of accounts) {
    if (account.closedAt) continue;
    balance[account.id] = 0;
    pots[account.id] = {};
  }
  for (const entry of [...entries].sort(byTime)) {
    for (const { accountId, goalId, amount, external, paid: spent, paymentId } of entry.lines) {
      if (spent) {
        paid[goalId] = (paid[goalId] ?? 0) - amount;
        if (paymentId) settled[paymentId] = (settled[paymentId] ?? 0) - amount;
      } else if (entry.at.toMillis() >= monthStart) {
        added[goalId] = (added[goalId] ?? 0) + amount;
      }
      if (!(accountId in balance)) continue;
      if (external) balance[accountId] += amount;
      // Whatever is left in a closed goal is free.
      if (open.has(goalId)) pots[accountId][goalId] = (pots[accountId][goalId] ?? 0) + amount;
    }
    for (const [accountId, amount] of Object.entries(entry.balances ?? {})) {
      if (accountId in balance) balance[accountId] = amount;
      checkedAt = entry.at.toMillis();
    }
  }

  const inGoals: Amounts = {};
  const free: Amounts = {};
  const saved: Amounts = {};
  for (const [accountId, pot] of Object.entries(pots)) {
    inGoals[accountId] = sum(pot);
    free[accountId] = balance[accountId] - inGoals[accountId];
    for (const [goalId, amount] of Object.entries(pot)) saved[goalId] = (saved[goalId] ?? 0) + amount;
  }
  const totals = { balance: sum(balance), inGoals: sum(inGoals), free: sum(free) };
  return { balance, pots, inGoals, free, saved, paid, settled, added, checkedAt, totals };
}

/** Whether something was taken out of a goal that is not in it, e.g. after deleting the entry that put it there. */
export function isOverdrawn({ pots }: Ledger): boolean {
  return Object.values(pots).some((pot) => Object.values(pot).some((amount) => amount < 0));
}

export const potOf = (ledger: Ledger, accountId: string, goalId: string): number => ledger.pots[accountId]?.[goalId] ?? 0;

// ---------------------------------------------------------------------------
// One goal
// ---------------------------------------------------------------------------

/** What was spent on a goal. In a reserve it does not count, because the money has to come back. */
export const paidFor = (ledger: Ledger, goal: WithId<SavingsGoal>): number => (goal.reserve ? 0 : (ledger.paid[goal.id] ?? 0));

/** `undefined`: open-ended. Without a target of its own, it is what the payments cost, or did cost. */
export function targetOf(ledger: Ledger, goal: WithId<SavingsGoal>): number | undefined {
  if (goal.target !== undefined) return goal.target;
  const planned = (goal.payments ?? []).reduce((total, { id, amount }) => total + (ledger.settled[id] ?? amount), 0);
  return planned || undefined;
}

/** What is still missing, `undefined` if the goal is open-ended. */
export function restOf(ledger: Ledger, goal: WithId<SavingsGoal>): number | undefined {
  const target = targetOf(ledger, goal);
  return target === undefined ? undefined : Math.max(0, target - (ledger.saved[goal.id] ?? 0) - paidFor(ledger, goal));
}

/** Whole percent, rounded down: 100 only once everything is there. */
export function progressOf(ledger: Ledger, goal: WithId<SavingsGoal>): number | undefined {
  const target = targetOf(ledger, goal);
  if (target === undefined) return undefined;
  const reached = (ledger.saved[goal.id] ?? 0) + paidFor(ledger, goal);
  return target <= 0 ? 100 : Math.max(0, Math.min(100, Math.floor((reached / target) * 100)));
}

export interface CoveredPayment extends PlannedPayment {
  state: 'paid' | 'covered' | 'partly' | 'open';
  /** How much of it the goal has. */
  covered: number;
}

/** The earliest first, without a date last. */
const byDue = (a: { due?: string }, b: { due?: string }) => (a.due ?? '9').localeCompare(b.due ?? '9');

/** The money in a goal covers its payments by date. */
export function coverage(ledger: Ledger, goal: WithId<SavingsGoal>): CoveredPayment[] {
  let left = Math.max(0, ledger.saved[goal.id] ?? 0);
  return [...(goal.payments ?? [])].sort(byDue).map((payment) => {
    if (ledger.settled[payment.id]) return { ...payment, state: 'paid', covered: ledger.settled[payment.id] };
    const covered = Math.min(left, payment.amount);
    left -= covered;
    return { ...payment, state: covered >= payment.amount ? 'covered' : covered > 0 ? 'partly' : 'open', covered };
  });
}

/** At least 1: what is due this month still needs to be saved in it. */
export function monthsUntil(due: string, now: number): number {
  const [year, month] = due.split('-').map(Number);
  const today = new Date(now);
  return Math.max(1, (year - today.getFullYear()) * 12 + month - 1 - today.getMonth());
}

/** What to save per month so that everything is there in time, in whole euros. 0 if nothing says when. */
export function monthlyNeed(ledger: Ledger, goal: WithId<SavingsGoal>, now: number): number {
  const rest = restOf(ledger, goal);
  if (goal.monthly) return Math.min(goal.monthly, rest ?? goal.monthly);
  let missing = 0;
  let most = 0;
  for (const payment of coverage(ledger, goal)) {
    if (payment.state === 'paid') continue;
    missing += payment.amount - payment.covered;
    if (payment.due) most = Math.max(most, missing / monthsUntil(payment.due, now));
  }
  if (goal.due && rest) most = Math.max(most, rest / monthsUntil(goal.due, now));
  return Math.ceil(most / 100) * 100;
}

// ---------------------------------------------------------------------------
// Moving money
// ---------------------------------------------------------------------------

/**
 * Accounts that money for a goal may come from without asking: never someone else's, unless it already holds money for the
 * goal. Those first, then the ones with the most free money.
 */
export function sourcesFor(goal: WithId<SavingsGoal>, accounts: WithId<SavingsAccount>[], ledger: Ledger): string[] {
  const holds = (id: string) => potOf(ledger, id, goal.id) > 0;
  const rank = ({ id, personId }: WithId<SavingsAccount>) => (holds(id) ? 0 : 2) + (personId === goal.personId ? 0 : 1);
  return accounts
    .filter((account) => !account.closedAt && (account.personId === goal.personId || holds(account.id)))
    .sort((a, b) => rank(a) - rank(b) || ledger.free[b.id] - ledger.free[a.id])
    .map((account) => account.id);
}

export interface Part {
  accountId: string;
  amount: number;
}

/** Takes an amount from the first account, and what it does not have from the next ones. */
export function splitAmount(amount: number, accountIds: string[], available: Amounts): { parts: Part[]; missing: number } {
  const parts: Part[] = [];
  let missing = amount > 0 ? amount : 0;
  for (const accountId of accountIds) {
    const part = Math.min(missing, Math.max(0, available[accountId] ?? 0));
    if (part > 0) parts.push({ accountId, amount: part });
    missing -= part;
  }
  return { parts, missing };
}

/** Shares out free money: `wanted` by goal, in this order. What one goal takes is gone for the next. */
export function shareOut(wanted: [WithId<SavingsGoal>, number][], accounts: WithId<SavingsAccount>[], ledger: Ledger) {
  const free = { ...ledger.free };
  return wanted.map(([goal, amount]) => {
    const split = splitAmount(amount, sourcesFor(goal, accounts, ledger), free);
    for (const part of split.parts) free[part.accountId] -= part.amount;
    return { goal, ...split };
  });
}

/** What each goal that is not full still needs this month, as far as there is free money for it. */
export function suggestions({ accounts, goals }: Savings, ledger: Ledger, now: number): [WithId<SavingsGoal>, number][] {
  const wanted = goals
    .filter((goal) => !goal.closedAt && restOf(ledger, goal) !== 0)
    .sort(byDue)
    .map((goal): [WithId<SavingsGoal>, number] => [
      goal,
      Math.max(0, monthlyNeed(ledger, goal, now) - Math.max(0, ledger.added[goal.id] ?? 0)),
    ]);
  return shareOut(wanted, accounts, ledger).map(({ goal, parts }) => [
    goal,
    parts.reduce((total, part) => total + part.amount, 0),
  ]);
}

/** What has to be recorded so that a goal has `wanted` in an account. */
export function correction(ledger: Ledger, accountId: string, goalId: string, wanted: number): SavingsLine[] {
  const amount = wanted - potOf(ledger, accountId, goalId);
  return amount === 0 ? [] : [{ accountId, goalId, amount }];
}
