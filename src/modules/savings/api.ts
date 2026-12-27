import { Timestamp, deleteField, doc, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { SavingsAccount, SavingsEntry, SavingsGoal, type SavingsLine, type WithId } from '../../../schema';
import { fireAndForget, writeAll } from '../../core/firebase';
import { householdCollection } from '../../core/paths';
import { useQuery } from '../../core/useQuery';
import type { Undo } from '../../lib/undo';

/** As everywhere: writes are not awaited, they take effect in the local cache immediately. */

const accountsCollection = (householdId: string) => householdCollection(householdId, 'savingsAccounts');
const goalsCollection = (householdId: string) => householdCollection(householdId, 'savingsGoals');
const entriesCollection = (householdId: string) => householdCollection(householdId, 'savingsEntries');

export function useSavingsAccounts(householdId: string) {
  return useQuery(`savingsAccounts:${householdId}`, () => accountsCollection(householdId), SavingsAccount);
}

export function useSavingsGoals(householdId: string) {
  return useQuery(`savingsGoals:${householdId}`, () => goalsCollection(householdId), SavingsGoal);
}

export function useSavingsEntries(householdId: string) {
  return useQuery(`savingsEntries:${householdId}`, () => entriesCollection(householdId), SavingsEntry);
}

export type AccountFields = Pick<SavingsAccount, 'name' | 'personId' | 'note'>;
export type GoalFields = Pick<SavingsGoal, 'name' | 'personId' | 'shares' | 'icon' | 'target' | 'due' | 'monthly' | 'reserve' | 'note'>;

/** Firestore does not accept `undefined`. */
function filled<T extends object>(fields: T): T {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;
}

/** For an update: what is `undefined` is removed. */
function changes(fields: object) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value ?? deleteField()]));
}

type NewEntry = Pick<SavingsEntry, 'lines' | 'balances'>;

const newEntry = (entry: NewEntry, createdBy: string, at = Timestamp.now()): SavingsEntry => ({ ...filled(entry), at, createdBy });

/** Creates an account with what is in it and returns its id immediately. */
export function createAccount(householdId: string, fields: AccountFields, balance: number, createdBy: string): string {
  const ref = doc(accountsCollection(householdId));
  const entry = newEntry({ lines: [], balances: { [ref.id]: balance } }, createdBy);
  const entryRef = doc(entriesCollection(householdId));
  writeAll([
    (batch) => {
      batch.set(ref, { ...filled(fields), createdAt: Timestamp.now() } satisfies SavingsAccount);
      batch.set(entryRef, entry);
    },
  ]);
  return ref.id;
}

export function updateAccount(householdId: string, accountId: string, fields: AccountFields): void {
  fireAndForget(updateDoc(doc(accountsCollection(householdId), accountId), changes(fields)));
}

/** `amounts`: what is already there for the goal, by account. */
export function createGoal(
  householdId: string,
  fields: GoalFields,
  amounts: { accountId: string; amount: number }[],
  createdBy: string,
): string {
  const ref = doc(goalsCollection(householdId));
  const lines = amounts.map((part) => ({ ...part, goalId: ref.id }));
  // The same time for both: that is how the rules know that this was there from the beginning.
  const createdAt = Timestamp.now();
  const entryRef = doc(entriesCollection(householdId));
  writeAll([
    (batch) => {
      batch.set(ref, { ...filled(fields), createdAt } satisfies SavingsGoal);
      if (lines.length > 0) batch.set(entryRef, newEntry({ lines }, createdBy, createdAt));
    },
  ]);
  return ref.id;
}

/** Also for its planned payments, which are always written together. */
export function updateGoal(householdId: string, goalId: string, fields: Partial<GoalFields> | Pick<SavingsGoal, 'payments'>): void {
  fireAndForget(updateDoc(doc(goalsCollection(householdId), goalId), changes(fields)));
}

export const newPaymentId = (householdId: string): string => doc(goalsCollection(householdId)).id;

export function addEntry(householdId: string, entry: NewEntry, createdBy: string): Undo {
  const ref = doc(entriesCollection(householdId));
  fireAndForget(setDoc(ref, newEntry(entry, createdBy)));
  return () => writeAll([(batch) => void batch.delete(ref)]);
}

/** Corrects an entry. Who recorded it and when stays. */
export function replaceEntry(householdId: string, before: WithId<SavingsEntry>, after: WithId<SavingsEntry>): Undo {
  const { id, ...data } = after;
  const { id: _, ...previous } = before;
  const ref = doc(entriesCollection(householdId), id);
  fireAndForget(setDoc(ref, filled(data)));
  return () => fireAndForget(setDoc(ref, previous));
}

export function deleteEntry(householdId: string, { id, ...data }: WithId<SavingsEntry>): Undo {
  const ref = doc(entriesCollection(householdId), id);
  writeAll([(batch) => void batch.delete(ref)]);
  return () => fireAndForget(setDoc(ref, data));
}

/** Closed goals no longer show up. `lines` free up what is still in it. */
export function closeGoal(householdId: string, goalId: string, lines: SavingsLine[], createdBy: string): Undo {
  const ref = doc(goalsCollection(householdId), goalId);
  const entryRef = doc(entriesCollection(householdId));
  writeAll([
    (batch) => {
      batch.update(ref, { closedAt: Timestamp.now() });
      if (lines.length > 0) batch.set(entryRef, newEntry({ lines }, createdBy));
    },
  ]);
  return () =>
    writeAll([
      (batch) => {
        batch.update(ref, { closedAt: deleteField() });
        if (lines.length > 0) batch.delete(entryRef);
      },
    ]);
}

export function reopenGoal(householdId: string, goalId: string): void {
  fireAndForget(updateDoc(doc(goalsCollection(householdId), goalId), { closedAt: deleteField() }));
}

/** Only for goals that nothing was recorded for. All others are closed. */
export function deleteGoal(householdId: string, { id, ...data }: WithId<SavingsGoal>): Undo {
  const ref = doc(goalsCollection(householdId), id);
  writeAll([(batch) => void batch.delete(ref)]);
  return () => fireAndForget(setDoc(ref, data));
}

export function closeAccount(householdId: string, accountId: string): Undo {
  const ref = doc(accountsCollection(householdId), accountId);
  fireAndForget(updateDoc(ref, { closedAt: Timestamp.now() }));
  return () => reopenAccount(householdId, accountId);
}

export function reopenAccount(householdId: string, accountId: string): void {
  fireAndForget(updateDoc(doc(accountsCollection(householdId), accountId), { closedAt: deleteField() }));
}
