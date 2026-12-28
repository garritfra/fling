import type { SavingsAccount, SavingsEntry, SavingsGoal, WithId } from '../../../schema';
import type { Amounts } from './ledger';

/** Goals that several people save for in a fixed ratio, e.g. half each, or a third and two thirds. */

const total = (amounts: Amounts): number => Object.values(amounts).reduce((sum, amount) => sum + amount, 0);

/** personId -> parts, `undefined` if the goal is not split. */
export function sharesOf(goal: Pick<SavingsGoal, 'shares' | 'personId'>): Amounts | undefined {
  if (goal.personId || !goal.shares) return undefined;
  const shares = Object.entries(goal.shares).filter(([, parts]) => parts > 0);
  return shares.length > 1 ? Object.fromEntries(shares) : undefined;
}

/** Whole euros stay whole euros when they are divided. */
export const inEuros = (amount: number): number => (amount % 100 === 0 ? 100 : 1);

/**
 * Divides an amount by weight. The parts always add up: what is left after rounding down goes to those who lost the most.
 * `otherwise`: the weights if all others are 0.
 */
export function divide(amount: number, weights: Amounts, unit = 1, otherwise: Amounts = {}): Amounts {
  const used = total(weights) > 0 ? weights : otherwise;
  const all = total(used);
  if (all <= 0) return Object.fromEntries(Object.keys(weights).map((id) => [id, 0]));
  const exact = Object.entries(used).map(([id, weight]) => ({ id, units: ((amount / unit) * weight) / all }));
  const parts = Object.fromEntries(exact.map(({ id, units }) => [id, Math.floor(units)]));
  let left = Math.round(amount / unit) - total(parts);
  for (const { id } of [...exact].sort((a, b) => (b.units % 1) - (a.units % 1))) {
    if (left <= 0) break;
    parts[id] += 1;
    left -= 1;
  }
  return Object.fromEntries(Object.entries(parts).map(([id, units]) => [id, units * unit]));
}

/** Money of a shared account, or of someone who has no part in the goal. Counts for everyone, by their share. */
const EVERYONE = '';

/**
 * Who saved how much of what a goal has reached. It counts for whoever the account belongs to, unless a line says
 * otherwise, and keeps counting for them when it moves to another account or pays for something.
 */
export function givenBy(
  goal: WithId<SavingsGoal>,
  accounts: WithId<SavingsAccount>[],
  /** In the order of time. */
  entries: SavingsEntry[],
  reached: number,
): Amounts {
  const shares = sharesOf(goal) ?? {};
  const owners = Object.fromEntries(accounts.map(({ id, personId }) => [id, personId]));
  const known = (personId: string | undefined) => (personId && personId in shares ? personId : EVERYONE);
  /** accountId -> whose money it is. */
  const pots: Record<string, Amounts> = {};
  const spent: Amounts = {};

  const add = (to: Amounts, id: string, amount: number) => (to[id] = (to[id] ?? 0) + amount);
  /** Takes from everyone who has something in it, by how much that is. */
  const move = (amount: number, from: Amounts, to: Amounts): number => {
    const available = total(from);
    const part = Math.min(amount, available);
    if (part <= 0) return amount;
    for (const id of Object.keys(from)) {
      const share = (part * from[id]) / available;
      from[id] -= share;
      add(to, id, share);
    }
    return amount - part;
  };

  for (const { lines } of entries) {
    const own = lines.filter((line) => line.goalId === goal.id);
    /** Taken out of one account and maybe put into another by the same entry. */
    const moving: Amounts = {};
    for (const { accountId, amount, paid } of own) {
      if (amount < 0) move(-amount, (pots[accountId] ??= {}), paid ? spent : moving);
    }
    for (const { accountId, amount, personId } of own) {
      if (amount <= 0) continue;
      const pot = (pots[accountId] ??= {});
      const added = personId ? amount : move(amount, moving, pot);
      add(pot, known(personId ?? owners[accountId]), added);
    }
  }

  const given = Object.fromEntries(Object.keys(shares).map((id) => [id, 0]));
  for (const amounts of [...Object.values(pots), ...(goal.reserve ? [] : [spent])]) {
    for (const [id, amount] of Object.entries(amounts)) if (id !== EVERYONE) given[id] += amount;
  }
  const rounded = Object.fromEntries(Object.entries(given).map(([id, amount]) => [id, Math.round(amount)]));
  const common = divide(Math.max(0, reached - total(rounded)), shares);
  return Object.fromEntries(Object.keys(shares).map((id) => [id, rounded[id] + common[id]]));
}

/** "1/3" for 1 of 3 parts, otherwise in percent. `undefined`: no short fraction. */
export function fraction(parts: number, all: number): [number, number] | undefined {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  if (!Number.isInteger(parts) || !Number.isInteger(all) || parts <= 0) return undefined;
  const by = gcd(parts, all);
  return all / by <= 5 ? [parts / by, all / by] : undefined;
}
