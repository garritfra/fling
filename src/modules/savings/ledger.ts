import type { PlannedPayment, SavingsAccount, SavingsEntry, SavingsGoal, SavingsLine, WithId } from '../../../schema';
import { divide, givenBy, inEuros, sharesOf } from './shares';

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
  /** By goal: added since the start of the month, without what was already there when it was created. */
  added: Amounts;
  /** Of split goals: goalId -> personId -> how much of what was reached is theirs, now and at the start of the month. */
  given: Record<string, Amounts>;
  givenBefore: Record<string, Amounts>;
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
  const created: Amounts = Object.fromEntries(goals.map((goal) => [goal.id, goal.createdAt.toMillis()]));
  const month = new Date(now);
  const monthStart = new Date(month.getFullYear(), month.getMonth()).getTime();
  let checkedAt: number | undefined;

  for (const account of accounts) {
    if (account.closedAt) continue;
    balance[account.id] = 0;
    pots[account.id] = {};
  }
  /** Before this month, or already there when the goal was created. */
  const isBefore = (entry: SavingsEntry, goalId: string) =>
    entry.at.toMillis() < monthStart || entry.at.toMillis() <= (created[goalId] ?? 0);
  const sorted = [...entries].sort(byTime);
  for (const entry of sorted) {
    for (const { accountId, goalId, amount, external, paid: spent, paymentId } of entry.lines) {
      if (spent) {
        paid[goalId] = (paid[goalId] ?? 0) - amount;
        if (paymentId) settled[paymentId] = (settled[paymentId] ?? 0) - amount;
      } else if (!isBefore(entry, goalId)) {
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

  const given: Record<string, Amounts> = {};
  const givenBefore: Record<string, Amounts> = {};
  for (const goal of goals) {
    if (!sharesOf(goal)) continue;
    const reached = (saved[goal.id] ?? 0) + (goal.reserve ? 0 : (paid[goal.id] ?? 0));
    const before = sorted.filter((entry) => isBefore(entry, goal.id));
    given[goal.id] = givenBy(goal, accounts, sorted, reached);
    givenBefore[goal.id] = givenBy(goal, accounts, before, reached - (added[goal.id] ?? 0));
  }
  const totals = { balance: sum(balance), inGoals: sum(inGoals), free: sum(free) };
  return { balance, pots, inGoals, free, saved, paid, settled, added, given, givenBefore, checkedAt, totals };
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
export function coverage(ledger: Ledger, goal: WithId<SavingsGoal>, saved = ledger.saved[goal.id] ?? 0): CoveredPayment[] {
  let left = Math.max(0, saved);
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

/**
 * What to save per month so that everything is there in time, in whole euros. 0 if nothing says when. Computed from the
 * start of the month, so that it stays the same while adding money.
 */
export function monthlyNeed(ledger: Ledger, goal: WithId<SavingsGoal>, now: number): number {
  const added = Math.max(0, ledger.added[goal.id] ?? 0);
  const target = targetOf(ledger, goal);
  const reached = (ledger.saved[goal.id] ?? 0) + paidFor(ledger, goal);
  const rest = target === undefined ? undefined : Math.max(0, target - reached + added);
  if (goal.monthly) return Math.min(goal.monthly, rest ?? goal.monthly);
  let missing = 0;
  let most = 0;
  for (const payment of coverage(ledger, goal, (ledger.saved[goal.id] ?? 0) - added)) {
    if (payment.state === 'paid') continue;
    missing += payment.amount - payment.covered;
    if (payment.due) most = Math.max(most, missing / monthsUntil(payment.due, now));
  }
  if (goal.due && rest) most = Math.max(most, rest / monthsUntil(goal.due, now));
  return Math.ceil(most / 100) * 100;
}

export interface MonthPlan {
  planned: number;
  /** What of it is not there yet. */
  left: number;
}

/** What a goal should get this month. */
export function monthPlan(ledger: Ledger, goal: WithId<SavingsGoal>, now: number): MonthPlan {
  const planned = monthlyNeed(ledger, goal, now);
  const left = Math.max(0, planned - Math.max(0, ledger.added[goal.id] ?? 0));
  return { planned, left: Math.min(left, restOf(ledger, goal) ?? left) };
}

export interface Part extends MonthPlan {
  personId: string;
  /** What they have saved for it. */
  given: number;
  /** What their part of the target is, `undefined` if the goal is open-ended. */
  target?: number;
}

/** Who saves how much of a split goal. Whoever is behind saves more per month, so that everybody arrives together. */
export function partsOf(ledger: Ledger, goal: WithId<SavingsGoal>, now: number): Part[] {
  const shares = sharesOf(goal);
  if (!shares) return [];
  const target = targetOf(ledger, goal);
  const targets = target === undefined ? undefined : divide(target, shares);
  const given = ledger.given[goal.id] ?? {};
  const before = ledger.givenBefore[goal.id] ?? {};
  const each = (value: (personId: string) => number): Amounts =>
    Object.fromEntries(Object.keys(shares).map((id) => [id, Math.max(0, value(id))]));

  const { planned, left } = monthPlan(ledger, goal, now);
  const plannedBy = divide(planned, targets ? each((id) => targets[id] - (before[id] ?? 0)) : shares, inEuros(planned), shares);
  const leftBy = divide(left, each((id) => plannedBy[id] - Math.max(0, (given[id] ?? 0) - (before[id] ?? 0))), inEuros(left), shares);
  return Object.keys(shares).map((personId) => ({
    personId,
    given: given[personId] ?? 0,
    target: targets?.[personId],
    planned: plannedBy[personId],
    left: leftBy[personId],
  }));
}

// ---------------------------------------------------------------------------
// Moving money
// ---------------------------------------------------------------------------

/**
 * Accounts that money for a goal may come from without asking: never someone else's, unless that person shares the goal or
 * the account already holds money for it. Those first, then the ones with the most free money. `personId`: only for this
 * person's part of a split goal, so from their own accounts first, then from the shared ones.
 */
export function sourcesFor(
  goal: WithId<SavingsGoal>,
  accounts: WithId<SavingsAccount>[],
  ledger: Ledger,
  personId?: string,
): string[] {
  const shares = sharesOf(goal) ?? {};
  const owner = personId ?? goal.personId;
  const holds = (id: string) => potOf(ledger, id, goal.id) > 0;
  const allowed = (account: WithId<SavingsAccount>) =>
    personId
      ? !account.personId || account.personId === personId
      : account.personId === owner || (!!account.personId && account.personId in shares) || holds(account.id);
  const rank = (account: WithId<SavingsAccount>) => {
    const [held, owned] = [holds(account.id) ? 0 : 1, account.personId === owner ? 0 : 1];
    return personId ? owned * 2 + held : held * 2 + owned;
  };
  return accounts
    .filter((account) => !account.closedAt && allowed(account))
    .sort((a, b) => rank(a) - rank(b) || ledger.free[b.id] - ledger.free[a.id])
    .map((account) => account.id);
}

export interface Source {
  accountId: string;
  amount: number;
}

/** Takes an amount from the first account, and what it does not have from the next ones. */
export function splitAmount(amount: number, accountIds: string[], available: Amounts): { parts: Source[]; missing: number } {
  const parts: Source[] = [];
  let missing = amount > 0 ? amount : 0;
  for (const accountId of accountIds) {
    const part = Math.min(missing, Math.max(0, available[accountId] ?? 0));
    if (part > 0) parts.push({ accountId, amount: part });
    missing -= part;
  }
  return { parts, missing };
}

/**
 * Shares out free money: `wanted` by goal, in this order. What one goal takes is gone for the next. For a split goal,
 * everybody's part comes from their own accounts. `strict`: nobody steps in for someone who does not have enough.
 */
export function shareOut(
  wanted: [WithId<SavingsGoal>, number][],
  accounts: WithId<SavingsAccount>[],
  ledger: Ledger,
  now: number,
  strict = false,
) {
  const free = { ...ledger.free };
  return wanted.map(([goal, amount]) => {
    const taken: Amounts = {};
    const take = (part: number, sources: string[]) => {
      const split = splitAmount(part, sources, free);
      for (const source of split.parts) {
        free[source.accountId] -= source.amount;
        taken[source.accountId] = (taken[source.accountId] ?? 0) + source.amount;
      }
      return split.missing;
    };

    let missing = amount > 0 ? amount : 0;
    const parts = partsOf(ledger, goal, now);
    if (parts.length > 0) {
      // First what is still missing this month, the rest by what everybody has to save in the end.
      const byPerson = (value: (part: Part) => number) => Object.fromEntries(parts.map((part) => [part.personId, value(part)]));
      const month = Math.min(missing, parts.reduce((total, part) => total + part.left, 0));
      const thisMonth = divide(month, byPerson((part) => part.left), inEuros(month), sharesOf(goal));
      const later = divide(
        missing - month,
        byPerson((part) => Math.max(0, (part.target ?? 0) - part.given - thisMonth[part.personId])),
        inEuros(missing - month),
        sharesOf(goal),
      );
      missing = parts.reduce(
        (total, { personId }) => total + take(thisMonth[personId] + later[personId], sourcesFor(goal, accounts, ledger, personId)),
        0,
      );
    }
    if (parts.length === 0 || !strict) missing = take(missing, sourcesFor(goal, accounts, ledger));
    return { goal, parts: Object.entries(taken).map(([accountId, part]): Source => ({ accountId, amount: part })), missing };
  });
}

/** When a goal needs its money: its date, or that of the next payment that is not covered. */
function nextDue(ledger: Ledger, goal: WithId<SavingsGoal>): { due?: string } {
  if (goal.due) return goal;
  return coverage(ledger, goal).find(({ state, due }) => due && (state === 'open' || state === 'partly')) ?? {};
}

/** What comes next first, without a date later, and what is reached last. */
export function byUrgency(goals: WithId<SavingsGoal>[], ledger: Ledger): WithId<SavingsGoal>[] {
  const done = (goal: WithId<SavingsGoal>) => Number(restOf(ledger, goal) === 0);
  return [...goals].sort((a, b) => done(a) - done(b) || byDue(nextDue(ledger, a), nextDue(ledger, b)));
}

/** What each goal that is not full still needs this month, as far as there is free money for it. */
export function suggestions({ accounts, goals }: Savings, ledger: Ledger, now: number): [WithId<SavingsGoal>, number][] {
  const wanted = byUrgency(goals, ledger)
    .filter((goal) => !goal.closedAt && restOf(ledger, goal) !== 0)
    .map((goal): [WithId<SavingsGoal>, number] => [goal, monthPlan(ledger, goal, now).left]);
  return shareOut(wanted, accounts, ledger, now, true).map(({ goal, parts }) => [
    goal,
    parts.reduce((total, part) => total + part.amount, 0),
  ]);
}

/** What has to be recorded so that a goal has `wanted` in an account. */
export function correction(ledger: Ledger, accountId: string, goalId: string, wanted: number): SavingsLine[] {
  const amount = wanted - potOf(ledger, accountId, goalId);
  return amount === 0 ? [] : [{ accountId, goalId, amount }];
}
