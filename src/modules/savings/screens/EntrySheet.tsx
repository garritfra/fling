import { useState } from 'react';
import { View } from 'react-native';
import type { SavingsEntry, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Chip, Input } from '../../../ui/components';
import { ActionRows, Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { deleteEntry, replaceEntry } from '../api';
import { dayText } from '../dates';
import { canReplace, withAmounts } from '../entries';
import { amountText, parseAmount, parseCell } from '../money';
import { sharesOf } from '../shares';
import { useSavings } from '../useSavings';
import { CalculatorKeys, CellRow, useCells } from './AmountCells';
import { entryTitle } from './entryTitle';
import { FieldLabel, Hint } from './parts';

/** Something from the history. All of its amounts can be corrected, and it can be deleted. */
export function EntrySheet({ entry, onClose }: { entry: WithId<SavingsEntry>; onClose: () => void }) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const view = useSavings();
  const { householdId, savings, now } = view;
  const { lines } = entry;
  const accountIds = Object.keys(entry.balances ?? {});
  const cells = useCells({
    ...Object.fromEntries(lines.map((line, index) => [`line${index}`, amountText(Math.abs(line.amount), language)])),
    ...Object.fromEntries(accountIds.map((id) => [id, amountText(entry.balances![id], language)])),
  });
  const [note, setNote] = useState(entry.note ?? '');
  /** Money for a split goal: whose part it is, if not that of the person the account belongs to. */
  const shared = lines.filter(({ goalId, amount }) => amount > 0 && savings.goals.some((goal) => goal.id === goalId && sharesOf(goal)));
  const people = [...new Set(shared.flatMap(({ goalId }) => Object.keys(savings.goals.find(({ id }) => id === goalId)?.shares ?? {})))];
  const personBefore = shared[0]?.personId;
  const [personId, setPersonId] = useState(personBefore);

  const amounts = lines.map((_, index) => parseCell(cells.texts[`line${index}`]));
  const balances = Object.fromEntries(accountIds.map((id) => [id, parseAmount(cells.texts[id])]));
  const readable = amounts.every((amount) => amount >= 0) && Object.values(balances).every((amount) => !isNaN(amount));
  const counted =
    personId === personBefore
      ? entry
      : {
          ...entry,
          lines: lines.map((line) => {
            const { personId: _, ...rest } = line;
            return shared.includes(line) ? { ...rest, ...(personId && { personId }) } : line;
          }),
        };
  const changed = { ...withAmounts(counted, amounts, entry.balances && balances), note: note.trim() || undefined };
  const empty = changed.lines.length === 0 && accountIds.length === 0;
  const used = readable && !canReplace(savings, entry.id, changed);
  const deletable = canReplace(savings, entry.id, undefined);
  const edited = cells.changed || personId !== personBefore || note.trim() !== (entry.note ?? '');

  function save() {
    offerUndo(t('savings.entryCorrected'), replaceEntry(householdId, entry, changed));
    onClose();
  }

  return (
    <Sheet
      title={entryTitle(entry, savings.goals, t)}
      subtitle={`${view.nameOf(entry.createdBy)}, ${dayText(entry.at.toMillis(), now, language)}`}
      unsaved={edited}
      onClose={onClose}
      footer={
        <>
          <CalculatorKeys cells={cells} />
          <Button title={t('common.save')} disabled={!edited || !readable || empty || used} onPress={save} />
        </>
      }
    >
      <Card>
        {lines.map((line, index) => {
          const bad = !(amounts[index] >= 0);
          return (
            <CellRow
              key={`line${index}`}
              cells={cells}
              id={`line${index}`}
              title={view.goalName(line.goalId)}
              detail={bad ? t('savings.notAnAmount') : view.accountName(line.accountId)}
              bad={bad}
              sign={line.amount < 0 ? '−' : '+'}
              label={`${view.goalName(line.goalId)}, ${view.accountName(line.accountId)}`}
            />
          );
        })}
        {accountIds.map((id) => (
          <CellRow
            key={id}
            cells={cells}
            id={id}
            title={view.accountName(id)}
            detail={isNaN(balances[id]) ? t('savings.notAnAmount') : t('savings.balance')}
            bad={isNaN(balances[id])}
          />
        ))}
      </Card>
      {shared.length > 0 && (
        <>
          <FieldLabel>{t('savings.countsFor')}</FieldLabel>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('savings.countsFor')}>
            {[undefined, ...people].map((id) => (
              <Chip
                key={id ?? ''}
                radio
                label={id ? view.nameOf(id) : t('savings.byAccount')}
                selected={personId === id}
                onPress={() => setPersonId(id)}
              />
            ))}
          </View>
          {!personId && <Hint>{t('savings.byAccountText')}</Hint>}
        </>
      )}
      {used && <Hint bad>{t('savings.alreadyUsed')}</Hint>}
      <FieldLabel>{t('savings.note')}</FieldLabel>
      <Input value={note} onChangeText={setNote} accessibilityLabel={t('savings.note')} />
      <View style={styles.actions}>
        <ActionRows
          actions={[
            {
              title: t('savings.deleteEntry'),
              detail: deletable ? t('savings.deleteEntryText') : t('savings.alreadyUsed'),
              icon: 'trash-outline',
              danger: true,
              disabled: !deletable,
              onPress: () => {
                offerUndo(t('savings.entryDeleted'), deleteEntry(householdId, entry));
                onClose();
              },
            },
          ]}
        />
      </View>
    </Sheet>
  );
}

const useStyles = createStyles(() => ({
  actions: { marginTop: spacing.l },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
}));
