import { describe, expect, it } from 'vitest';
import type { SavingsAccount, SavingsEntry, SavingsGoal, SavingsLine, WithId } from '../../schema';
import { canReplace, entryKind, history, withAmounts } from '../../src/modules/savings/entries';
import {
  computeLedger,
  correction,
  coverage,
  monthPlan,
  monthlyNeed,
  monthsUntil,
  partsOf,
  progressOf,
  restOf,
  shareOut,
  sourcesFor,
  splitAmount,
  suggestions,
  targetOf,
  type Savings,
} from '../../src/modules/savings/ledger';
import { amountText, formatChange, formatMoney, formatWhole, parseAmount, parseCell } from '../../src/modules/savings/money';
import { currentMonth, forecast, monthOf, paceOf, reachedIn, timeline } from '../../src/modules/savings/outlook';
import { divide, fraction, sharesOf } from '../../src/modules/savings/shares';
import { reasonLines, reasonsFor } from '../../src/modules/savings/reasons';

const at = (day: string) => ({ toMillis: () => new Date(`${day}T12:00:00`).getTime() });
const NOW = at('2026-12-27').toMillis();

const account = (id: string, more: Partial<SavingsAccount> = {}): WithId<SavingsAccount> => ({
  id,
  name: id,
  createdAt: at('2026-01-01'),
  ...more,
});
const goal = (id: string, more: Partial<SavingsGoal> = {}): WithId<SavingsGoal> => ({
  id,
  name: id,
  createdAt: at('2026-01-01'),
  ...more,
});
const line = (accountId: string, goalId: string, amount: number, more: Partial<SavingsLine> = {}): SavingsLine => ({
  accountId,
  goalId,
  amount,
  ...more,
});
let nextId = 0;
const entry = (day: string, lines: SavingsLine[], balances?: Record<string, number>): WithId<SavingsEntry> => ({
  id: `e${++nextId}`,
  lines,
  ...(balances && { balances }),
  at: at(day),
  createdBy: 'alex',
});

/** A joint account and one of Kim's, a wedding and Kim's emergency fund. */
function sample(...entries: WithId<SavingsEntry>[]): Savings {
  return {
    accounts: [account('joint'), account('kim', { personId: 'kim' })],
    goals: [goal('wedding', { target: 1000 }), goal('fund', { personId: 'kim', target: 500, reserve: true })],
    entries: [
      entry('2026-11-01', [], { joint: 800, kim: 600 }),
      entry('2026-11-02', [line('joint', 'wedding', 300), line('kim', 'fund', 500)]),
      ...entries,
    ],
  };
}
const ledgerOf = (savings: Savings) => computeLedger(savings, NOW);

describe('Amounts', () => {
  it('are read in both notations', () => {
    expect(parseAmount('1.050,50')).toBe(105050);
    expect(parseAmount('1,050.50')).toBe(105050);
    expect(parseAmount('3.000')).toBe(300000);
    expect(parseAmount('3,000')).toBe(300000);
    expect(parseAmount('12,5')).toBe(1250);
    expect(parseAmount('€ 1 200')).toBe(120000);
  });

  it('can be a calculation', () => {
    expect(parseAmount('5414+1050')).toBe(646400);
    expect(parseAmount('100 - 20,50')).toBe(7950);
    expect(parseAmount('100−100')).toBe(0);
    expect(parseAmount('-20')).toBe(-2000);
  });

  it('are not guessed', () => {
    for (const text of ['', 'abc', '5+', '1e5', '+', '99999999999999']) expect(parseAmount(text)).toBeNaN();
    expect(parseCell('')).toBe(0);
    expect(parseCell('x')).toBeNaN();
  });

  it('show cents only if there are any', () => {
    expect(formatMoney(123400, 'en')).toBe('€1,234');
    expect(formatMoney(123450, 'en')).toBe('€1,234.50');
    expect(formatMoney(-123450, 'de').replace(/\s/g, ' ')).toBe('−1.234,50 €');
    expect(formatWhole(123450, 'en')).toBe('€1,235');
    expect(formatWhole(-20, 'en')).toBe('€0');
    expect(formatChange(100, 'en')).toBe('+€1');
  });

  it('are the same after showing them in a field', () => {
    for (const cents of [0, 5, 1250, 123456, 300000]) {
      for (const language of ['en', 'de'] as const) expect(parseAmount(amountText(cents, language))).toBe(cents);
    }
  });
});

describe('Money in accounts', () => {
  it('is in a goal or free', () => {
    const ledger = ledgerOf(sample());
    expect(ledger.free).toEqual({ joint: 500, kim: 100 });
    expect(ledger.saved).toEqual({ wedding: 300, fund: 500 });
    expect(ledger.totals).toEqual({ balance: 1400, inGoals: 800, free: 600 });
  });

  it('comes from free money or from outside', () => {
    const ledger = ledgerOf(
      sample(entry('2026-12-01', [line('joint', 'wedding', 100)]), entry('2026-12-02', [line('joint', 'wedding', 50, { external: true })])),
    );
    expect(ledger.balance.joint).toBe(850);
    expect(ledger.free.joint).toBe(400);
    expect(ledger.saved.wedding).toBe(450);
    expect(ledger.added).toEqual({ wedding: 150 });
  });

  it('still counts as progress when it was spent, but not in a reserve', () => {
    const savings = sample(
      entry('2026-12-01', [line('joint', 'wedding', -200, { external: true, paid: true })]),
      entry('2026-12-02', [line('kim', 'fund', -200, { external: true })]),
    );
    const ledger = ledgerOf(savings);
    const [wedding, fund] = savings.goals;
    expect(ledger.balance).toEqual({ joint: 600, kim: 400 });
    expect(ledger.free).toEqual({ joint: 500, kim: 100 });
    expect([progressOf(ledger, wedding), restOf(ledger, wedding)]).toEqual([30, 700]);
    expect([progressOf(ledger, fund), restOf(ledger, fund)]).toEqual([60, 200]);
  });

  it('follows the last balance that was typed in, in the order of time', () => {
    const later = entry('2026-12-10', [], { joint: 900 });
    const before = entry('2026-12-05', [line('joint', 'wedding', 100, { external: true })]);
    const ledger = ledgerOf(sample(later, before));
    expect(ledger.balance.joint).toBe(900);
    expect(ledger.free.joint).toBe(500);
    expect(ledger.checkedAt).toBe(later.at.toMillis());
  });

  it('can be less than the goals need', () => {
    expect(ledgerOf(sample(entry('2026-12-10', [], { joint: 200 }))).free.joint).toBe(-100);
  });

  it('no longer counts in closed accounts, and is free in closed goals', () => {
    const savings = sample();
    savings.accounts[1].closedAt = at('2026-12-01');
    savings.goals[0].closedAt = at('2026-12-01');
    expect(ledgerOf(savings).totals).toEqual({ balance: 800, inGoals: 0, free: 800 });
  });
});

describe('Planned payments', () => {
  const wedding = goal('wedding', {
    payments: [
      { id: 'dj', name: 'DJ', amount: 1500, due: '2027-06' },
      { id: 'venue', name: 'Venue', amount: 5000, due: '2027-05' },
      { id: 'deposit', name: 'Deposit', amount: 600, due: '2026-11' },
      { id: 'rings', name: 'Rings', amount: 400 },
    ],
  });
  const savings: Savings = {
    accounts: [account('joint')],
    goals: [wedding],
    entries: [
      entry('2026-10-01', [line('joint', 'wedding', 6500)], { joint: 9000 }),
      entry('2026-11-01', [line('joint', 'wedding', -700, { external: true, paid: true, paymentId: 'deposit' })]),
    ],
  };

  it('are covered by date', () => {
    expect(coverage(ledgerOf(savings), wedding).map(({ id, state, covered }) => [id, state, covered])).toEqual([
      ['deposit', 'paid', 700],
      ['venue', 'covered', 5000],
      ['dj', 'partly', 800],
      ['rings', 'open', 0],
    ]);
  });

  it('are the target if there is no other, with what they really cost', () => {
    expect(targetOf(ledgerOf(savings), wedding)).toBe(7600);
    expect(targetOf(ledgerOf(savings), { ...wedding, target: 9000 })).toBe(9000);
    expect(targetOf(ledgerOf(savings), goal('open'))).toBeUndefined();
  });
});

describe('Pace', () => {
  const pace = (more: Partial<SavingsGoal>, saved = 0) => {
    const fund = goal('g', more);
    const savings = { accounts: [account('a')], goals: [fund], entries: [entry('2026-10-01', [line('a', 'g', saved)], { a: saved })] };
    return monthlyNeed(ledgerOf(savings), fund, NOW);
  };

  it('is what is needed to be there in time, in whole euros', () => {
    expect(monthsUntil('2027-06', NOW)).toBe(6);
    expect(monthsUntil('2026-12', NOW)).toBe(1);
    expect(monthsUntil('2026-01', NOW)).toBe(1);
    expect(pace({ target: 120000, due: '2027-06' })).toBe(20000);
    expect(pace({ target: 100000, due: '2027-06' })).toBe(16700);
    expect(pace({ target: 100000, due: '2027-06' }, 100000)).toBe(0);
  });

  it('covers every payment in time, not only the last one', () => {
    const payments = [
      { id: 'a', name: 'a', amount: 90000, due: '2027-03' },
      { id: 'b', name: 'b', amount: 30000, due: '2027-12' },
    ];
    expect(pace({ payments })).toBe(30000);
    expect(pace({ payments }, 90000)).toBe(2500);
  });

  it('can be set by hand, and is unknown without a date', () => {
    expect(pace({ target: 100000, monthly: 5000 })).toBe(5000);
    expect(pace({ target: 100000, monthly: 5000 }, 98000)).toBe(2000);
    expect(pace({ target: 100000 })).toBe(0);
  });
});

describe('This month', () => {
  const trip = goal('trip', { target: 120000, due: '2027-06' });
  const saved = (...entries: WithId<SavingsEntry>[]): Savings => ({
    accounts: [account('a')],
    goals: [trip],
    entries: [entry('2026-10-01', [], { a: 200000 }), ...entries],
  });
  const planOf = (savings: Savings) => monthPlan(ledgerOf(savings), trip, NOW);

  it('asks for the same amount until it is there', () => {
    expect(planOf(saved())).toEqual({ planned: 20000, left: 20000 });
    expect(planOf(saved(entry('2026-12-03', [line('a', 'trip', 5000)])))).toEqual({ planned: 20000, left: 15000 });
    expect(planOf(saved(entry('2026-12-03', [line('a', 'trip', 20000)])))).toEqual({ planned: 20000, left: 0 });
    expect(planOf(saved(entry('2026-12-03', [line('a', 'trip', 50000)])))).toEqual({ planned: 20000, left: 0 });
  });

  it('does not count what was already there when the goal was created', () => {
    const created = goal('trip', { target: 120000, due: '2027-06', createdAt: at('2026-12-20') });
    const savings = { ...saved(entry('2026-12-20', [line('a', 'trip', 60000)])), goals: [created] };
    expect(monthPlan(ledgerOf(savings), created, NOW)).toEqual({ planned: 10000, left: 10000 });
  });

  it('adds up all goals by who saves for them', () => {
    const goals = [
      trip,
      goal('own', { personId: 'kim', target: 100000, monthly: 3000 }),
      goal('split', { target: 60000, due: '2027-06', shares: { alex: 1, kim: 1 } }),
      goal('someday', { target: 5000 }),
    ];
    const savings = { ...saved(entry('2026-12-03', [line('a', 'trip', 5000)])), goals };
    expect(monthOf(savings, ledgerOf(savings), NOW)).toEqual({
      planned: 33000,
      left: 28000,
      by: [
        { personId: undefined, planned: 20000, left: 15000 },
        { personId: 'kim', planned: 8000, left: 8000 },
        { personId: 'alex', planned: 5000, left: 5000 },
      ],
    });
  });
});

describe('Outlook', () => {
  const bike = goal('bike', { target: 100000, createdAt: at('2026-09-10') });
  const savings = (...entries: WithId<SavingsEntry>[]): Savings => ({ accounts: [account('a')], goals: [bike], entries });
  const start = entry('2026-09-10', [line('a', 'bike', 40000)], { a: 500000 });

  it('goes on like in the last three months, without the one in which the goal was created', () => {
    expect(paceOf(savings(start), bike, NOW)).toBe(0);
    const steady = savings(start, entry('2026-10-05', [line('a', 'bike', 6000)]), entry('2026-12-05', [line('a', 'bike', 9000)]));
    expect(paceOf(steady, bike, NOW)).toBe(5000);
    expect(forecast(steady, ledgerOf(steady), bike, NOW)).toEqual({ month: '2027-09', monthly: 5000 });
  });

  it('counts the current month only once there is something', () => {
    expect(paceOf(savings(start, entry('2026-11-05', [line('a', 'bike', 8000)])), bike, NOW)).toBe(4000);
  });

  it('knows no date without money coming in, or if it is too far away', () => {
    expect(reachedIn(1000, 0, NOW)).toBeUndefined();
    expect(reachedIn(0, 100, NOW)).toBeUndefined();
    expect(reachedIn(100000000, 100, NOW)).toBeUndefined();
    expect(reachedIn(30000, 10000, NOW)).toBe('2027-02');
    expect(reachedIn(30000, 10000, NOW, true)).toBe('2027-03');
    expect(currentMonth(NOW)).toBe('2026-12');
  });

  it('looks back month by month, and what was paid stays', () => {
    const paid = savings(
      start,
      entry('2026-11-05', [line('a', 'bike', 10000)]),
      entry('2026-12-05', [line('a', 'bike', -30000, { paid: true, external: true })]),
    );
    expect(timeline(paid, NOW).map(({ month, inGoals, free, reached }) => [month, inGoals, free, reached.bike])).toEqual([
      ['2026-09', 40000, 460000, 40000],
      ['2026-10', 40000, 460000, 40000],
      ['2026-11', 50000, 450000, 50000],
      ['2026-12', 20000, 450000, 50000],
    ]);
    expect(timeline(paid, NOW, 2)).toHaveLength(2);
    expect(timeline(savings(), NOW)).toEqual([]);
  });
});

describe('Split goals', () => {
  const accounts = [account('joint'), account('alex', { personId: 'alex' }), account('kim', { personId: 'kim' })];
  const house = goal('house', { target: 90000, due: '2027-06', shares: { alex: 1, kim: 2 } });
  const saved = (...entries: WithId<SavingsEntry>[]): Savings => ({
    accounts,
    goals: [house],
    entries: [entry('2026-10-01', [], { joint: 100000, alex: 100000, kim: 100000 }), ...entries],
  });
  const parts = (savings: Savings) => partsOf(ledgerOf(savings), savings.goals[0], NOW);
  const given = (savings: Savings) => Object.fromEntries(parts(savings).map((part) => [part.personId, part.given]));

  it('divide without losing a cent', () => {
    expect(divide(10000, { a: 1, b: 2 })).toEqual({ a: 3333, b: 6667 });
    expect(divide(10000, { a: 1, b: 2 }, 100)).toEqual({ a: 3300, b: 6700 });
    expect(divide(10001, { a: 1, b: 1, c: 1 })).toEqual({ a: 3334, b: 3334, c: 3333 });
    expect(divide(100, { a: 0, b: 0 }, 1, { a: 1, b: 3 })).toEqual({ a: 25, b: 75 });
    expect(divide(100, { a: 0 })).toEqual({ a: 0 });
  });

  it('need at least two people, and belong to nobody alone', () => {
    expect(sharesOf(goal('g', { shares: { alex: 1, kim: 0 } }))).toBeUndefined();
    expect(sharesOf(goal('g', { shares: { alex: 1, kim: 1 }, personId: 'alex' }))).toBeUndefined();
    expect(sharesOf(house)).toEqual({ alex: 1, kim: 2 });
    expect([fraction(1, 3), fraction(3200, 5600), fraction(2, 4)]).toEqual([[1, 3], undefined, [1, 2]]);
  });

  it('say who saves how much, in total and this month', () => {
    expect(parts(saved())).toEqual([
      { personId: 'alex', given: 0, target: 30000, planned: 5000, left: 5000 },
      { personId: 'kim', given: 0, target: 60000, planned: 10000, left: 10000 },
    ]);
  });

  it('count money for whoever the account belongs to, and shared money by the ratio', () => {
    expect(given(saved(entry('2026-11-01', [line('alex', 'house', 3000), line('kim', 'house', 5000), line('joint', 'house', 900)])))).toEqual({
      alex: 3300,
      kim: 5600,
    });
  });

  it('can count money in an account for the other person', () => {
    expect(given(saved(entry('2026-11-01', [line('alex', 'house', 3000, { personId: 'kim' }), line('alex', 'house', 1000)])))).toEqual({
      alex: 1000,
      kim: 3000,
    });
  });

  it('keep who saved it when money moves or pays for something', () => {
    const start = entry('2026-11-01', [line('alex', 'house', 3000), line('alex', 'house', 1000, { personId: 'kim' })]);
    const moved = entry('2026-11-02', [line('joint', 'house', 4000), line('alex', 'house', -4000)]);
    const paid = entry('2026-11-03', [line('joint', 'house', -2000, { paid: true, external: true })]);
    const freed = entry('2026-11-04', [line('joint', 'house', -1000)]);
    expect(given(saved(start, moved))).toEqual({ alex: 3000, kim: 1000 });
    expect(given(saved(start, moved, paid))).toEqual({ alex: 3000, kim: 1000 });
    expect(given(saved(start, moved, paid, freed))).toEqual({ alex: 2250, kim: 750 });
  });

  it('ask more of whoever is behind, so that both arrive together', () => {
    const [alex, kim] = parts(saved(entry('2026-11-01', [line('alex', 'house', 30000)])));
    expect([alex.planned, kim.planned]).toEqual([0, 10000]);
  });

  it('only ask for what is still missing this month', () => {
    const [alex, kim] = parts(saved(entry('2026-12-01', [line('alex', 'house', 5000)])));
    expect([alex, kim].map(({ planned, left }) => [planned, left])).toEqual([
      [5000, 0],
      [10000, 10000],
    ]);
    // Someone took over the other's part: nothing is left to do.
    expect(parts(saved(entry('2026-12-01', [line('alex', 'house', 15000)]))).map(({ left }) => left)).toEqual([0, 0]);
  });

  it('take everybody’s part from their own accounts', () => {
    const savings = saved();
    const ledger = ledgerOf(savings);
    expect(sourcesFor(house, accounts, ledger, 'kim')).toEqual(['kim', 'joint']);
    expect(shareOut([[house, 15000]], accounts, ledger, NOW)[0].parts).toEqual([
      { accountId: 'alex', amount: 5000 },
      { accountId: 'kim', amount: 10000 },
    ]);
  });

  it('never suggest that one steps in for the other, but allow it', () => {
    const savings = saved(entry('2026-11-01', [], { joint: 0, kim: 2000 }));
    const ledger = ledgerOf(savings);
    expect(suggestions(savings, ledger, NOW).map(([, amount]) => amount)).toEqual([7000]);
    expect(shareOut([[house, 15000]], accounts, ledger, NOW)[0]).toMatchObject({
      parts: [
        { accountId: 'alex', amount: 13000 },
        { accountId: 'kim', amount: 2000 },
      ],
      missing: 0,
    });
  });
});

describe('Moving money', () => {
  it('never takes it from someone else without asking, unless it already holds some for the goal', () => {
    const savings = sample();
    const [wedding, fund] = savings.goals;
    expect(sourcesFor(wedding, savings.accounts, ledgerOf(savings))).toEqual(['joint']);
    expect(sourcesFor(fund, savings.accounts, ledgerOf(savings))).toEqual(['kim']);
    savings.entries.push(entry('2026-12-01', [line('kim', 'wedding', 50)]));
    expect(sourcesFor(wedding, savings.accounts, ledgerOf(savings))).toEqual(['joint', 'kim']);
  });

  it('continues with the next account if one does not have enough', () => {
    expect(splitAmount(700, ['b', 'a'], { a: 500, b: 300 })).toEqual({
      parts: [
        { accountId: 'b', amount: 300 },
        { accountId: 'a', amount: 400 },
      ],
      missing: 0,
    });
    expect(splitAmount(700, ['a', 'c'], { a: 500, b: 300, c: -10 }).missing).toBe(200);
  });

  it('does not share out the same money twice', () => {
    const savings = sample();
    const [wedding] = savings.goals;
    const second = goal('second');
    const shares = shareOut([[wedding, 400], [second, 200]], savings.accounts, ledgerOf(savings), NOW);
    expect(shares.map(({ parts, missing }) => [parts, missing])).toEqual([
      [[{ accountId: 'joint', amount: 400 }], 0],
      [[{ accountId: 'joint', amount: 100 }], 100],
    ]);
  });

  it('suggests what is needed this month and was not added yet', () => {
    const savings: Savings = {
      accounts: [account('a')],
      goals: [goal('later', { target: 120000, due: '2027-12' }), goal('soon', { target: 60000, due: '2027-06' }), goal('full', { target: 100 })],
      entries: [entry('2026-11-01', [line('a', 'full', 100)], { a: 14100 }), entry('2026-12-02', [line('a', 'soon', 2000)])],
    };
    expect(suggestions(savings, ledgerOf(savings), NOW).map(([{ id }, amount]) => [id, amount])).toEqual([
      ['soon', 8000],
      ['later', 4000],
    ]);
  });
});

describe('Changing amounts afterwards', () => {
  it('records the difference', () => {
    const ledger = ledgerOf(sample());
    expect(correction(ledger, 'joint', 'wedding', 300)).toEqual([]);
    expect(correction(ledger, 'joint', 'wedding', 120)).toEqual([line('joint', 'wedding', -180)]);
    expect(correction(ledger, 'kim', 'wedding', 100)).toEqual([line('kim', 'wedding', 100)]);
  });

  it('moves money between accounts without changing the goal', () => {
    const savings = sample();
    const before = ledgerOf(savings);
    savings.entries.push(entry('2026-12-01', [...correction(before, 'joint', 'wedding', 200), ...correction(before, 'kim', 'wedding', 100)]));
    const after = ledgerOf(savings);
    expect(after.saved).toEqual(before.saved);
    expect(after.balance).toEqual(before.balance);
    expect(after.free).toEqual({ joint: 600, kim: 0 });
  });

  it('keeps the direction of an entry and drops lines without an amount', () => {
    const original = entry('2026-12-01', [line('joint', 'wedding', -200, { paid: true }), line('kim', 'fund', 50)]);
    expect(withAmounts(original, [150, 0], undefined).lines).toEqual([line('joint', 'wedding', -150, { paid: true })]);
    expect(withAmounts(original, [200, 50], { joint: 5 })).toMatchObject({ id: original.id, balances: { joint: 5 } });
  });

  it('is not possible for money that was used since', () => {
    const added = entry('2026-12-01', [line('joint', 'wedding', 200)]);
    const paid = entry('2026-12-02', [line('joint', 'wedding', -400, { external: true, paid: true })]);
    const savings = sample(added, paid);
    expect(canReplace(savings, added.id, undefined)).toBe(false);
    expect(canReplace(savings, added.id, withAmounts(added, [50], undefined))).toBe(false);
    expect(canReplace(savings, added.id, withAmounts(added, [100], undefined))).toBe(true);
    expect(canReplace(savings, paid.id, undefined)).toBe(true);
  });
});

describe('History', () => {
  const { goals } = sample();
  const kind = (lines: SavingsLine[], balances?: Record<string, number>) => entryKind(entry('2026-12-01', lines, balances), goals);

  it('says what an entry did', () => {
    expect(kind([], { joint: 1 })).toBe('balances');
    expect(kind([line('joint', 'wedding', 1)])).toBe('added');
    expect(kind([line('joint', 'wedding', -1, { paid: true })])).toBe('paid');
    expect(kind([line('joint', 'wedding', -1)])).toBe('freed');
    expect(kind([line('kim', 'fund', -1)])).toBe('taken');
    expect(kind([line('joint', 'wedding', -1), line('kim', 'wedding', 1)])).toBe('changed');
  });

  it('starts with the latest', () => {
    const { entries } = sample();
    expect(history(entries).map(({ id }) => id)).toEqual([entries[1].id, entries[0].id]);
    expect(history(entries, (e) => e.lines.length === 0)).toEqual([entries[0]]);
  });
});

describe('When there is less in an account', () => {
  const savings = sample();
  const reasons = (accountId: string, amount: number, rises = {}) =>
    reasonsFor(ledgerOf(savings), accountId, amount, ['wedding', 'fund'], rises);

  it('only offers what has enough money for it', () => {
    expect(reasons('joint', 300)).toEqual([{ kind: 'free' }, { kind: 'goal', goalId: 'wedding' }]);
    expect(reasons('joint', 400)).toEqual([{ kind: 'free' }]);
    expect(reasons('kim', 200)).toEqual([{ kind: 'goal', goalId: 'fund' }, { kind: 'later' }]);
    expect(reasons('kim', 600)).toEqual([{ kind: 'later' }]);
  });

  it('offers another account that has more in the same update', () => {
    expect(reasons('joint', 300, { kim: 300 })).toContainEqual({ kind: 'moved', goalId: 'wedding', accountId: 'kim' });
    expect(reasons('joint', 300, { kim: 299 })).toHaveLength(2);
  });

  it('settles the shortfall', () => {
    const after = (accountId: string, amount: number, reason: Parameters<typeof reasonLines>[0], balances: Record<string, number>) =>
      ledgerOf(sample(entry('2026-12-20', reasonLines(reason, accountId, amount, savings.goals), balances)));
    const spent = after('kim', 200, { kind: 'goal', goalId: 'fund' }, { kim: 400 });
    expect([spent.free.kim, spent.saved.fund, spent.paid.fund]).toEqual([100, 300, undefined]);
    const paid = after('joint', 300, { kind: 'goal', goalId: 'wedding' }, { joint: 500 });
    expect([paid.free.joint, paid.saved.wedding, paid.paid.wedding]).toEqual([500, 0, 300]);
    const moved = after('joint', 300, { kind: 'moved', goalId: 'wedding', accountId: 'kim' }, { joint: 500, kim: 900 });
    expect([moved.free, moved.saved.wedding]).toEqual([{ joint: 500, kim: 100 }, 300]);
    expect(after('kim', 200, { kind: 'later' }, { kim: 400 }).free.kim).toBe(-100);
  });
});
