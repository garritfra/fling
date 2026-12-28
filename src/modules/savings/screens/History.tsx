import { useState } from 'react';
import type { SavingsEntry, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Card, Row } from '../../../ui/components';
import { nameList } from '../../../ui/confirm';
import { RowsHeader } from '../../shopping/screens/CheckRow';
import { dayText } from '../dates';
import { history, total } from '../entries';
import type { SavingsView } from '../useSavings';
import { EntrySheet } from './EntrySheet';
import { entryTitle } from './entryTitle';

/** What happened, the latest first. Every entry can be opened to correct or delete it. */
export function History({
  title,
  view,
  goalId,
  accountId,
  limit = 5,
}: {
  title: string;
  view: SavingsView;
  /** Only what happened to one goal or account. */
  goalId?: string;
  accountId?: string;
  limit?: number;
}) {
  const { t, language } = useI18n();
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<WithId<SavingsEntry> | null>(null);
  const { savings, now } = view;
  const linesOf = (entry: SavingsEntry) =>
    entry.lines.filter((line) => (!goalId || line.goalId === goalId) && (!accountId || line.accountId === accountId));
  const entries = history(
    savings.entries,
    (entry) => linesOf(entry).length > 0 || (!goalId && (!accountId || entry.balances?.[accountId] !== undefined)),
  );
  if (entries.length === 0) return null;

  const row = (entry: WithId<SavingsEntry>) => {
    const lines = linesOf(entry);
    // On the page of a goal, the accounts are what is not known yet, everywhere else the goals.
    const names = [...new Set(lines.map((line) => (goalId ? view.accountName(line.accountId) : view.goalName(line.goalId))))];
    const amount = total(lines);
    const balance = accountId && entry.balances?.[accountId];
    return (
      <Row
        key={entry.id}
        title={entryTitle(entry, savings.goals, t)}
        detail={[
          `${view.nameOf(entry.createdBy)}, ${dayText(entry.at.toMillis(), now, language)}`,
          names.length > 3
            ? t('savings.andMore', { names: names.slice(0, 2).join(', '), count: names.length - 2 })
            : names.length > 0 && nameList(names),
          entry.note,
        ]
          .filter(Boolean)
          .join(' · ')}
        value={typeof balance === 'number' ? view.money(balance) : amount ? view.change(amount) : undefined}
        chevron
        onPress={() => setOpened(entry)}
      />
    );
  };
  return (
    <>
      <RowsHeader title={title} />
      <Card>
        {entries.slice(0, all ? undefined : limit).map(row)}
        {!all && entries.length > limit && (
          <Row title={t('savings.showAll', { count: entries.length })} tone="accent" onPress={() => setAll(true)} />
        )}
      </Card>
      {opened && <EntrySheet entry={opened} onClose={() => setOpened(null)} />}
    </>
  );
}
