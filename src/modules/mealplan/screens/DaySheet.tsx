import { useState } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Button, Card, Row, Stepper, SwitchRow } from '../../../ui/components';
import { showToast } from '../../../ui/messages';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { changeDays, daysFilled, fill, type DayPatch, type PlanChange } from '../changes';
import { addDays, daysBetween, daysFrom, longDay } from '../dates';
import { openDays, type PlanState } from '../suggest';
import { daysText } from '../texts';
import { PICK_DAYS } from '../view';
import { DayGrid } from './DayGrid';

const NOTHING: DayPatch = { people: null, littleTime: null, noMeal: null };

/**
 * What is different about a day: who eats, little time, nothing to cook. "Until" says the same for
 * the days after it, e.g. for a trip. Suggestions that no longer fit are replaced right away.
 *
 * It is also where a plan gets a span of its own: the button suggests dishes for exactly these days,
 * e.g. from Wednesday to the next Wednesday.
 */
export function DaySheet({
  state,
  first,
  last,
  newId,
  act,
  onAdd,
  onClose,
}: {
  state: PlanState;
  first: string;
  last: string;
  newId: () => string;
  act: (changes: PlanChange[], message?: string) => void;
  onAdd: (date: string) => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const [until, setUntil] = useState(last);
  const dates = daysFrom(first, daysBetween(first, until) + 1);
  const day = state.days.get(first) ?? {};
  const people = day.people ?? state.householdSize;

  /** Only says that something can be taken back if dishes changed: a switch takes itself back. */
  function change(days: readonly string[], patch: DayPatch) {
    const changes = changeDays(state, days, patch, newId);
    const adjusted = changes.some((step) => step.type === 'add' || step.type === 'remove');
    act(changes, adjusted ? t('day.adjusted') : undefined);
  }

  /**
   * If something is set for the first day, the days that join get the same and those that leave are
   * as usual again. Without anything set, "Until" only chooses days and leaves them as they are.
   */
  function changeUntil(next: string) {
    const carries = Object.keys(day).length > 0;
    if (carries && next > until) change(daysFrom(addDays(until, 1), daysBetween(until, next)), { ...NOTHING, ...day });
    if (carries && next < until) change(daysFrom(addDays(next, 1), daysBetween(next, until)), NOTHING);
    setUntil(next);
  }

  // For one day, "Add a dish" shows the suggestions with their reasons. The button is for a span.
  const toFill = dates.length > 1 && state.dishes.length > 0 ? openDays(state, dates).length : 0;
  function suggestDishes() {
    const changes = fill(state, dates, newId);
    const count = daysFilled(changes);
    // The plan shows what happened.
    onClose();
    if (count === 0) showToast(t('plan.noneFits'), true);
    else act(changes, t('plan.filled', { count }));
  }

  return (
    <Sheet
      title={first === until ? longDay(first, language) : daysText(first, until, language)}
      footer={toFill > 0 ? <Button title={t('plan.suggest', { count: toFill })} onPress={suggestDishes} /> : undefined}
      onClose={onClose}
    >
      <Text style={styles.label}>{t('day.until')}</Text>
      <View style={styles.days}>
        {/* The first day is the day itself: tapping it means only this day. */}
        <DayGrid
          first={first}
          count={Math.max(PICK_DAYS, daysBetween(first, last) + 1)}
          selected={until}
          from={first}
          language={language}
          onPick={changeUntil}
        />
      </View>
      <View style={styles.cards}>
        <Card>
          <Row
            title={t('day.people')}
            detail={day.people ? undefined : t('day.household')}
            trailing={
              <Stepper value={people} onChange={(value) => change(dates, { people: value === state.householdSize ? null : value })} />
            }
          />
          <SwitchRow
            title={t('day.littleTime')}
            detail={t('day.littleTimeText')}
            value={day.littleTime === true}
            onChange={(value) => change(dates, { littleTime: value ? true : null })}
          />
          <SwitchRow
            title={t('day.noMeal')}
            detail={t('day.noMealText')}
            value={day.noMeal === true}
            onChange={(value) => change(dates, { noMeal: value ? true : null })}
          />
        </Card>
        {first === until && !day.noMeal && (
          <Card>
            <Row title={t('day.add')} icon="add" tone="accent" onPress={() => onAdd(first)} />
          </Card>
        )}
      </View>
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  days: { marginTop: spacing.s },
  cards: { gap: spacing.m, marginTop: spacing.l },
}));
