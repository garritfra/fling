import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { SavingsGoal, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Button, Card, Chip, Input, SwitchRow } from '../../../ui/components';
import { confirmDiscard } from '../../../ui/confirm';
import { SheetFrame, SheetPage, afterClosing } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { createGoal, updateGoal } from '../api';
import { monthText } from '../dates';
import { iconOf } from '../icons';
import { monthsUntil, paidFor, targetOf } from '../ledger';
import { amountText, parseAmount, parseCell } from '../money';
import { reachedIn } from '../outlook';
import { sharesOf } from '../shares';
import { useSavings } from '../useSavings';
import { CalculatorKeys, CellRow, useCells } from './AmountCells';
import { IconChoice } from './GoalIcon';
import { MonthField } from './MonthField';
import { OwnerChips } from './OwnerChips';
import { FieldLabel, Hint } from './parts';
import { SplitFields } from './SplitFields';

type Plan = 'date' | 'monthly' | 'none';
const WAYS = [
  ['date', 'savings.wayDate'],
  ['monthly', 'savings.wayMonthly'],
  ['none', 'savings.wayNone'],
] as const;

/** Creates a goal, or edits one. A new one also asks what is already there for it, if anything is free. */
export function GoalSheet({ goal, onClose }: { goal?: WithId<SavingsGoal>; onClose: () => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const view = useSavings();
  const { householdId, me, openAccounts, ledger, now, money } = view;
  const shown = (cents: number | undefined) => (cents === undefined ? '' : amountText(cents, language));
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(shown(goal?.target));
  const [due, setDue] = useState(goal?.due);
  const [monthly, setMonthly] = useState(shown(goal?.monthly));
  /** How to get there. Only one of the three makes sense at a time. */
  const [plan, setPlan] = useState<Plan>(goal?.due ? 'date' : goal?.monthly ? 'monthly' : 'none');
  const [icon, setIcon] = useState(goal?.icon);
  const [choosingIcon, setChoosingIcon] = useState(false);
  const [personId, setPersonId] = useState(goal?.personId);
  const [shares, setShares] = useState(goal?.shares);
  const [reserve, setReserve] = useState(goal?.reserve ?? false);
  const [note, setNote] = useState(goal?.note ?? '');
  const [allocating, setAllocating] = useState(false);
  const cells = useCells({});

  /** `undefined`: empty, `NaN`: not an amount. */
  const optional = (text: string) => (text.trim() ? parseAmount(text) : undefined);
  const valid = (amount: number | undefined) => amount === undefined || amount > 0;
  // A reserve is needed whenever it is needed.
  const way = reserve && plan === 'date' ? 'none' : plan;
  const fields = {
    name: name.trim(),
    personId,
    shares: personId ? undefined : shares && sharesOf({ shares }),
    icon,
    target: optional(target),
    due: way === 'date' ? due : undefined,
    monthly: way === 'monthly' ? optional(monthly) : undefined,
    reserve: reserve || undefined,
    note: note.trim() || undefined,
  };
  const ready = !!fields.name && valid(fields.target) && valid(fields.monthly) && !!shares === !!(shares && sharesOf({ shares }));
  const unsaved = goal
    ? name !== goal.name ||
      target !== shown(goal.target) ||
      due !== goal.due ||
      monthly !== shown(goal.monthly) ||
      personId !== goal.personId ||
      icon !== goal.icon ||
      JSON.stringify(shares) !== JSON.stringify(goal.shares) ||
      reserve !== !!goal.reserve ||
      note !== (goal.note ?? '')
    : !!fields.name && (!!target.trim() || !!due || !!monthly.trim() || !!shares || cells.changed);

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

  /** What the numbers mean, right while typing them. */
  const targetNow = valid(fields.target)
    ? (fields.target ?? (goal?.payments?.length ? targetOf(ledger, { ...goal, target: undefined }) : undefined))
    : undefined;
  const reached = goal ? (ledger.saved[goal.id] ?? 0) + paidFor(ledger, goal) : 0;
  const rest = targetNow === undefined ? undefined : Math.max(0, targetNow - reached);
  /** Per month since the start of this one, like on the page of the goal. */
  const added = goal ? Math.max(0, ledger.added[goal.id] ?? 0) : 0;
  const monthlyNow = valid(fields.monthly) ? fields.monthly : undefined;
  const month = rest && monthlyNow ? reachedIn(rest, monthlyNow, now, added >= monthlyNow) : undefined;
  const outlook =
    rest && fields.due
      ? t('savings.paceUntil', {
          amount: money(Math.ceil((rest + added) / monthsUntil(fields.due, now) / 100) * 100),
          date: monthText(fields.due, language),
        })
      : month && t('savings.thereIn', { date: monthText(month, language) });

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
          <View style={styles.name}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('savings.icon')}
              aria-expanded={choosingIcon}
              style={({ pressed }) => pressed && styles.pressed}
              onPress={() => setChoosingIcon(!choosingIcon)}
            >
              <View style={styles.icon}>
                <Ionicons name={iconOf({ name, icon })} size={24} color={colors.primary} />
              </View>
            </Pressable>
            <Input
              value={name}
              onChangeText={setName}
              style={styles.nameField}
              autoFocus={!goal}
              placeholder={t('savings.goalExample')}
              accessibilityLabel={t('common.name')}
            />
          </View>
          {choosingIcon && (
            <IconChoice
              value={iconOf({ name, icon })}
              onChange={(chosen) => {
                setIcon(chosen);
                setChoosingIcon(false);
              }}
            />
          )}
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
          <FieldLabel>{t('savings.how')}</FieldLabel>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('savings.how')}>
            {WAYS.filter(([key]) => key !== 'date' || !reserve).map(([key, label]) => (
              <Chip key={key} radio label={t(label)} selected={way === key} onPress={() => setPlan(key)} />
            ))}
          </View>
          {way === 'date' && (
            <View style={styles.below}>
              <MonthField title={t('savings.untilWhen')} value={due} now={now} startOpen={!due} onChange={setDue} />
            </View>
          )}
          {way === 'monthly' && (
            <View style={styles.below}>
              <Input
                value={monthly}
                onChangeText={setMonthly}
                keyboardType="decimal-pad"
                placeholder={t('savings.monthly')}
                accessibilityLabel={t('savings.monthly')}
              />
            </View>
          )}
          {!valid(fields.monthly) ? <Hint bad>{t('savings.notAnAmount')}</Hint> : outlook && <Hint>{outlook}</Hint>}
          <OwnerChips label={t('savings.belongsTo')} view={view} value={personId} onChange={setPersonId} />
          {!personId && <SplitFields view={view} value={shares} target={targetNow} onChange={setShares} />}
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

const useStyles = createStyles((colors) => ({
  apart: { marginTop: spacing.l },
  below: { marginTop: spacing.m },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  name: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  nameField: { flex: 1 },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.6 },
}));
