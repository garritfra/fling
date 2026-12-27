import type { SavingsGoal, WithId } from '../../../schema';
import { computeLedger, monthPlan, paidFor, partsOf, restOf, type Ledger, type MonthPlan, type Savings } from './ledger';

/** Looking back and ahead: how it went month by month, what is planned for this one, and when a goal will be reached. */

const indexOf = (time: number) => {
  const date = new Date(time);
  return date.getFullYear() * 12 + date.getMonth();
};

/** 'YYYY-MM' */
export const monthAt = (index: number): string => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;

export const currentMonth = (now: number): string => monthAt(indexOf(now));

// ---------------------------------------------------------------------------
// This month
// ---------------------------------------------------------------------------

export interface Month extends MonthPlan {
  /** Who still has something to do, everyone (`undefined`) first. */
  by: ({ personId: string | undefined } & MonthPlan)[];
}

/** What is planned for this month in all goals together. A split goal counts for each person with their part. */
export function monthOf({ goals }: Savings, ledger: Ledger, now: number): Month {
  const by = new Map<string | undefined, MonthPlan>();
  for (const goal of goals) {
    if (goal.closedAt) continue;
    const parts = partsOf(ledger, goal, now);
    for (const part of parts.length > 0 ? parts : [{ ...monthPlan(ledger, goal, now), personId: goal.personId }]) {
      const before = by.get(part.personId) ?? { planned: 0, left: 0 };
      by.set(part.personId, { planned: before.planned + part.planned, left: before.left + part.left });
    }
  }
  const rows = [...by].map(([personId, plan]) => ({ personId, ...plan })).filter(({ planned }) => planned > 0);
  const add = (key: 'planned' | 'left') => rows.reduce((total, row) => total + row[key], 0);
  return {
    planned: add('planned'),
    left: add('left'),
    by: rows.sort((a, b) => Number(!!a.personId) - Number(!!b.personId)),
  };
}

// ---------------------------------------------------------------------------
// When a goal will be reached
// ---------------------------------------------------------------------------

/** More than this says nothing. */
const MAX_MONTHS = 30 * 12;

/**
 * What was added per month lately: the average of up to three months. The month a goal was created in does not count, because
 * that is when everything that was already there is typed in. 0 if nothing can be said yet.
 */
export function paceOf({ entries }: Savings, goal: WithId<SavingsGoal>, now: number): number {
  const current = indexOf(now);
  const months = new Map<number, number>();
  for (const { at, lines } of entries) {
    for (const { goalId, amount, paid, external } of lines) {
      // What was used does not make anyone slower.
      if (goalId !== goal.id || paid || (external && amount < 0)) continue;
      const month = indexOf(at.toMillis());
      months.set(month, (months.get(month) ?? 0) + amount);
    }
  }
  // The current month is not over yet, so it only counts once there is something.
  const last = months.has(current) ? current : current - 1;
  const first = Math.max(indexOf(goal.createdAt.toMillis()) + 1, last - 2);
  if (first > last) return 0;
  let added = 0;
  for (let month = first; month <= last; month += 1) added += months.get(month) ?? 0;
  return Math.max(0, Math.round(added / (last - first + 1)));
}

/** The month in which `rest` is there with `monthly` a month, `undefined` if that is too far away to say. */
export function reachedIn(rest: number, monthly: number, now: number, addedThisMonth = false): string | undefined {
  if (!(rest > 0) || !(monthly > 0)) return undefined;
  const months = Math.ceil(rest / monthly) - (addedThisMonth ? 0 : 1);
  return months > MAX_MONTHS ? undefined : monthAt(indexOf(now) + months);
}

export interface Forecast {
  /** 'YYYY-MM' */
  month: string;
  monthly: number;
}

/** When a goal is reached if it goes on like in the last months. */
export function forecast(savings: Savings, ledger: Ledger, goal: WithId<SavingsGoal>, now: number): Forecast | undefined {
  const rest = restOf(ledger, goal);
  const monthly = paceOf(savings, goal, now);
  const month = rest && reachedIn(rest, monthly, now, (ledger.added[goal.id] ?? 0) > 0);
  return month ? { month, monthly } : undefined;
}

// ---------------------------------------------------------------------------
// Month by month
// ---------------------------------------------------------------------------

export interface MonthEnd {
  /** 'YYYY-MM' */
  month: string;
  inGoals: number;
  free: number;
  /** By goal: saved and paid. */
  reached: Record<string, number>;
}

/** How it was at the end of each month, up to now. At most `limit` months. */
export function timeline(savings: Savings, now: number, limit = 12): MonthEnd[] {
  if (savings.entries.length === 0) return [];
  const current = indexOf(now);
  const first = Math.max(current - limit + 1, Math.min(...savings.entries.map((entry) => indexOf(entry.at.toMillis()))));
  // Split goals need more work, and nobody asks for that here.
  const goals = savings.goals.map(({ shares: _, ...goal }) => goal);
  const months: MonthEnd[] = [];
  for (let month = first; month <= current; month += 1) {
    const entries = savings.entries.filter((entry) => indexOf(entry.at.toMillis()) <= month);
    const ledger = computeLedger({ ...savings, goals, entries }, now);
    months.push({
      month: monthAt(month),
      inGoals: ledger.totals.inGoals,
      free: ledger.totals.free,
      reached: Object.fromEntries(goals.map((goal) => [goal.id, (ledger.saved[goal.id] ?? 0) + paidFor(ledger, goal)])),
    });
  }
  return months;
}
