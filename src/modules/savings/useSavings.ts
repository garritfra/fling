import { useMemo } from 'react';
import type { SavingsAccount, SavingsGoal, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useNow } from '../../core/useNow';
import { useI18n } from '../../i18n';
import { useSavingsAccounts, useSavingsEntries, useSavingsGoals } from './api';
import { computeLedger } from './ledger';
import { formatChange, formatMoney, formatWhole } from './money';

const HOUR = 60 * 60 * 1000;

const byAge = (a: WithId<SavingsAccount | SavingsGoal>, b: WithId<SavingsAccount | SavingsGoal>) =>
  a.createdAt.toMillis() - b.createdAt.toMillis() || (a.id < b.id ? -1 : 1);

/** Everything the screens of the module need. The data is shared, so any of them can call this. */
export function useSavings() {
  const { t, language } = useI18n();
  const { household, me, people } = useReadySession();
  const accounts = useSavingsAccounts(household.id);
  const goals = useSavingsGoals(household.id);
  const entries = useSavingsEntries(household.id);
  // Only for the current month and the age of the balances.
  const now = useNow(HOUR);

  const savings = useMemo(
    () => ({
      accounts: [...accounts.data].sort(byAge),
      goals: [...goals.data].sort(byAge),
      entries: entries.data,
    }),
    [accounts.data, goals.data, entries.data],
  );
  const ledger = useMemo(() => computeLedger(savings, now), [savings, now]);

  return useMemo(() => {
    const nameOf = (personId: string | undefined) =>
      personId === undefined
        ? t('savings.together')
        : (people.find((person) => person.id === personId)?.displayName ?? t('household.unnamed'));
    /** Who an account or goal can belong to, besides everyone. */
    const owners = [me, ...people.filter((person) => person.id !== me.id)].filter(
      ({ uid, removedAt }) => !removedAt && (!uid || household.memberUids.includes(uid)),
    );
    const owned = (thing: SavingsAccount | SavingsGoal | undefined) =>
      thing?.personId ? t('savings.owned', { name: thing.name, person: nameOf(thing.personId) }) : (thing?.name ?? '');
    return {
      householdId: household.id,
      me,
      savings,
      openAccounts: savings.accounts.filter((account) => !account.closedAt),
      openGoals: savings.goals.filter((goal) => !goal.closedAt),
      ledger,
      now,
      loaded: accounts.loaded && goals.loaded && entries.loaded,
      owners,
      nameOf,
      /** With the person it belongs to, where it is not clear from the section. */
      accountName: (id: string) => owned(savings.accounts.find((account) => account.id === id)),
      goalName: (id: string) => owned(savings.goals.find((goal) => goal.id === id)),
      money: (cents: number) => formatMoney(cents, language),
      whole: (cents: number) => formatWhole(cents, language),
      change: (cents: number) => formatChange(cents, language),
      percent: (value: number) => (language === 'de' ? `${value}\u00a0%` : `${value}%`),
    };
  }, [household, me, people, savings, ledger, now, accounts.loaded, goals.loaded, entries.loaded, language, t]);
}

export type SavingsView = ReturnType<typeof useSavings>;

/** Groups by who it belongs to: everyone first, then oneself, then the others. No titles for someone who is alone. */
export function byOwner<T extends SavingsAccount | SavingsGoal>(things: T[], view: SavingsView) {
  const ids = new Set([undefined, ...view.owners.map((person) => person.id), ...things.map((thing) => thing.personId)]);
  const alone = view.owners.length < 2 && things.every((thing) => !thing.personId);
  return [...ids]
    .map((personId) => ({
      key: personId ?? '',
      title: alone ? undefined : view.nameOf(personId),
      things: things.filter((thing) => thing.personId === personId),
    }))
    .filter((group) => group.things.length > 0);
}
