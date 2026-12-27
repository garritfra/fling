import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SavingsEntry, SavingsGoal, type WithId } from '../../schema';
import { addEntry, closeGoal, createAccount, createGoal, deleteEntry, replaceEntry, updateGoal } from '../../src/modules/savings/api';
import { withAmounts } from '../../src/modules/savings/entries';

const written = new Map<string, object>();
const REMOVED = 'removed';
let nextId = 0;
vi.mock('@react-native-firebase/firestore', () => {
  const update = (ref: { path: string }, data: object) => void written.set(ref.path, { ...written.get(ref.path), ...data });
  return {
    Timestamp: { now: () => ({ toMillis: () => 100 }) },
    deleteField: () => REMOVED,
    collection: (_db: unknown, ...path: string[]) => path.join('/'),
    doc: (parent: string, id = `new${++nextId}`) => ({ path: `${parent}/${id}`, id }),
    setDoc: async (ref: { path: string }, data: object) => void written.set(ref.path, data),
    updateDoc: async (ref: { path: string }, data: object) => update(ref, data),
  };
});
vi.mock('../../src/core/firebase', () => ({
  db: {},
  fireAndForget: () => {},
  writeAll: (writes: ((batch: object) => void)[]) => {
    const batch = {
      set: (ref: { path: string }, data: object) => void written.set(ref.path, data),
      update: (ref: { path: string }, data: object) => void written.set(ref.path, { ...written.get(ref.path), ...data }),
      delete: (ref: { path: string }) => void written.delete(ref.path),
    };
    writes.forEach((write) => write(batch));
  },
}));

const at = { toMillis: () => 1 };
const entries = () => [...written].filter(([path]) => path.includes('/savingsEntries/')).map(([, data]) => data);

describe('Saving', () => {
  beforeEach(() => written.clear());

  it('creates an account with its balance', () => {
    const id = createAccount('h1', { name: 'Cash', personId: undefined }, 5000, 'alex');
    expect(written.get(`households/h1/savingsAccounts/${id}`)).toEqual({ name: 'Cash', createdAt: expect.anything() });
    expect(entries()).toEqual([{ lines: [], balances: { [id]: 5000 }, at: expect.anything(), createdBy: 'alex' }]);
  });

  it('creates a goal with what is already there', () => {
    const id = createGoal('h1', { name: 'Roof', target: 100 }, [{ accountId: 'cash', amount: 50 }], 'alex');
    expect(entries()).toMatchObject([{ lines: [{ accountId: 'cash', goalId: id, amount: 50 }] }]);
    written.clear();
    createGoal('h1', { name: 'Roof' }, [], 'alex');
    expect(entries()).toEqual([]);
  });

  it('removes what is no longer set', () => {
    updateGoal('h1', 'roof', { name: 'Roof', target: undefined });
    expect(written.get('households/h1/savingsGoals/roof')).toEqual({ name: 'Roof', target: REMOVED });
  });

  it('takes back an entry, a correction and a deletion', () => {
    const undoAdding = addEntry('h1', { lines: [{ accountId: 'a', goalId: 'g', amount: 5 }] }, 'alex');
    expect(entries()).toHaveLength(1);
    undoAdding();
    expect(entries()).toEqual([]);

    const stored = { lines: [{ accountId: 'a', goalId: 'g', amount: 5, color: 'red' }], at, createdBy: 'kim', mood: 'good' };
    const entry: WithId<SavingsEntry> = { ...SavingsEntry.parse(stored), id: 'e1' };
    const undoChange = replaceEntry('h1', entry, withAmounts(entry, [7], undefined));
    // Also keeps what only a newer version knows.
    expect(entries()).toEqual([{ ...stored, lines: [{ ...stored.lines[0], amount: 7 }] }]);
    undoChange();
    expect(entries()).toEqual([stored]);
    const undoDeleting = deleteEntry('h1', entry);
    expect(entries()).toEqual([]);
    undoDeleting();
    expect(entries()).toEqual([stored]);
  });

  it('closes a goal and frees up its money', () => {
    const goal = { name: 'Roof', createdAt: at };
    expect(SavingsGoal.parse(goal)).toEqual(goal);
    written.set('households/h1/savingsGoals/roof', goal);
    const undo = closeGoal('h1', 'roof', [{ accountId: 'a', goalId: 'roof', amount: -5 }], 'alex');
    expect(written.get('households/h1/savingsGoals/roof')).toHaveProperty('closedAt.toMillis');
    expect(entries()).toHaveLength(1);
    undo();
    expect(written.get('households/h1/savingsGoals/roof')).toEqual({ ...goal, closedAt: REMOVED });
    expect(entries()).toEqual([]);
  });
});
