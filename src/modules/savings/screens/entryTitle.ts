import type { SavingsEntry, SavingsGoal, WithId } from '../../../../schema';
import type { Translate, TranslationKey } from '../../../i18n';
import { entryKind, type EntryKind } from '../entries';

const TITLES: Record<EntryKind, TranslationKey> = {
  balances: 'savings.entryBalances',
  paid: 'savings.entryPaid',
  added: 'savings.entryAdded',
  taken: 'savings.entryTaken',
  freed: 'savings.entryFreed',
  changed: 'savings.entryChanged',
};

/** The payment it settled, or what kind of entry it is. */
export function entryTitle(entry: SavingsEntry, goals: WithId<SavingsGoal>[], t: Translate): string {
  const kind = entryKind(entry, goals);
  const paymentId = entry.lines.find((line) => line.paymentId)?.paymentId;
  const payment = paymentId && goals.flatMap((goal) => goal.payments ?? []).find(({ id }) => id === paymentId);
  return payment ? payment.name : t(TITLES[kind]);
}
