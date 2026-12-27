import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { SavingsGoal, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Button, Card, Input, SwitchRow } from '../../../ui/components';
import { confirmDiscard } from '../../../ui/confirm';
import { SheetFrame, SheetPage, afterClosing } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { createGoal, updateGoal } from '../api';
import { amountText, parseAmount, parseCell } from '../money';
import { useSavings } from '../useSavings';
import { CalculatorKeys, CellRow, useCells } from './AmountCells';
import { MonthField } from './MonthField';
import { OwnerChips } from './OwnerChips';
import { FieldLabel, Hint } from './parts';

/** Creates a goal, or edits one. A new one also asks what is already there for it, if anything is free. */
export function GoalSheet({ goal, onClose }: { goal?: WithId<SavingsGoal>; onClose: () => void }) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const view = useSavings();
  const { householdId, me, openAccounts, ledger, now, money } = view;
  const shown = (cents: number | undefined) => (cents === undefined ? '' : amountText(cents, language));
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(shown(goal?.target));
  const [due, setDue] = useState(goal?.due);
  const [monthly, setMonthly] = useState(shown(goal?.monthly));
  const [personId, setPersonId] = useState(goal?.personId);
  const [reserve, setReserve] = useState(goal?.reserve ?? false);
  const [note, setNote] = useState(goal?.note ?? '');
  const [allocating, setAllocating] = useState(false);
  const cells = useCells({});

  /** `undefined`: empty, `NaN`: not an amount. */
  const optional = (text: string) => (text.trim() ? parseAmount(text) : undefined);
  const valid = (amount: number | undefined) => amount === undefined || amount > 0;
  const fields = {
    name: name.trim(),
    personId,
    target: optional(target),
    due: reserve ? undefined : due,
    // With a date, it is computed.
    monthly: due && !reserve ? undefined : optional(monthly),
    reserve: reserve || undefined,
    note: note.trim() || undefined,
  };
  const ready = !!fields.name && valid(fields.target) && valid(fields.monthly);
  const unsaved = goal
    ? name !== goal.name ||
      target !== shown(goal.target) ||
      due !== goal.due ||
      monthly !== shown(goal.monthly) ||
      personId !== goal.personId ||
      reserve !== !!goal.reserve ||
      note !== (goal.note ?? '')
    : !!fields.name && (!!target.trim() || !!due || !!monthly.trim() || cells.changed);

  const sources = [
    ...openAccounts.filter((account) => account.personId === personId),
    ...openAccounts.filter((account) => account.personId !== personId),
  ].filter(({ id }) => ledger.free[id] > 0);
  const amounts = sources.map(({ id }) => ({ accountId: id, amount: parseCell(cells.texts[id] ?? '') }));
  const problem = ({ accountId, amount }: (typeof amounts)[number]) =>
    !(amount >= 0)
      ? t('savings.notAnAmount')
      : amount > ledger.free[accountId]
        ? t('savings.moreThanFree', { amount: money(amount - ledger.free[accountId]) })
        : undefined;

  function save() {
    if (goal) {
      updateGoal(householdId, goal.id, fields);
      onClose();
      return;
    }
    const id = createGoal(
      householdId,
      fields,
      amounts.filter(({ amount }) => amount > 0),
      me.id,
    );
    onClose();
    afterClosing(() => router.push({ pathname: '/savings-goal/[id]', params: { id } }));
  }

  const close = () => (unsaved ? confirmDiscard(onClose) : onClose());
  const back = allocating ? () => setAllocating(false) : undefined;
  return (
    <SheetFrame onBack={back} onClose={close}>
      {allocating ? (
        <SheetPage
          title={t('savings.alreadyThere')}
          subtitle={fields.name}
          onBack={back}
          onClose={close}
          footer={
            <>
              <CalculatorKeys cells={cells} />
              <Button title={t('savings.createGoal')} disabled={amounts.some((part) => problem(part))} onPress={save} />
            </>
          }
        >
          <Card>
            {amounts.map((part) => {
              const bad = problem(part);
              return (
                <CellRow
                  key={part.accountId}
                  cells={cells}
                  id={part.accountId}
                  title={view.accountName(part.accountId)}
                  detail={bad ?? t('savings.amountFree', { amount: money(ledger.free[part.accountId] - part.amount) })}
                  bad={!!bad}
                />
              );
            })}
          </Card>
          <Hint>{t('savings.alreadyThereText')}</Hint>
        </SheetPage>
      ) : (
        <SheetPage
          title={t(goal ? 'savings.editGoal' : 'savings.newGoal')}
          onClose={close}
          footer={
            <Button
              title={t(goal ? 'common.save' : sources.length > 0 ? 'common.next' : 'savings.createGoal')}
              disabled={!ready}
              onPress={() => (!goal && sources.length > 0 ? setAllocating(true) : save())}
            />
          }
        >
          <FieldLabel>{t('common.name')}</FieldLabel>
          <Input
            value={name}
            onChangeText={setName}
            autoFocus={!goal}
            placeholder={t('savings.goalExample')}
            accessibilityLabel={t('common.name')}
          />
          <FieldLabel>{t('savings.howMuch')}</FieldLabel>
          <Input
            value={target}
            onChangeText={setTarget}
            keyboardType="decimal-pad"
            placeholder={t('savings.canStayEmpty')}
            accessibilityLabel={t('savings.howMuch')}
          />
          {!valid(fields.target) && <Hint bad>{t('savings.notAnAmount')}</Hint>}
          {!!goal?.payments?.length && !fields.target && <Hint>{t('savings.targetIsSum')}</Hint>}
          {!reserve && (
            <View style={styles.apart}>
              <MonthField title={t('savings.untilWhen')} value={due} now={now} onChange={setDue} />
            </View>
          )}
          {(reserve || !due) && (
            <>
              <FieldLabel>{t('savings.monthly')}</FieldLabel>
              <Input
                value={monthly}
                onChangeText={setMonthly}
                keyboardType="decimal-pad"
                placeholder={t('savings.canStayEmpty')}
                accessibilityLabel={t('savings.monthly')}
              />
              {!valid(fields.monthly) && <Hint bad>{t('savings.notAnAmount')}</Hint>}
            </>
          )}
          <OwnerChips label={t('savings.belongsTo')} view={view} value={personId} onChange={setPersonId} />
          {goal && (
            <>
              <FieldLabel>{t('savings.note')}</FieldLabel>
              <Input value={note} onChangeText={setNote} accessibilityLabel={t('savings.note')} />
            </>
          )}
          <View style={styles.apart}>
            <Card>
              <SwitchRow
                title={t('savings.reserve')}
                detail={t('savings.reserveText')}
                value={reserve}
                onChange={setReserve}
              />
            </Card>
          </View>
        </SheetPage>
      )}
    </SheetFrame>
  );
}

const useStyles = createStyles(() => ({ apart: { marginTop: spacing.l } }));
