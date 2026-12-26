import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Card, Chip, Row, Stepper, SwitchRow } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { changeDays, type DayPatch, type PlanChange } from '../changes';
import { addDays, daysBetween, daysFrom, longDay, shortDay } from '../dates';
import type { PlanState } from '../suggest';
import { daysText } from '../texts';
import { PLAN_DAYS } from '../view';

const NOTHING: DayPatch = { people: null, littleTime: null, noMeal: null };

/**
 * What is different about a day: who eats, little time, nothing to cook. "Until" says the same for
 * the days after it, e.g. for a trip. Suggestions that no longer fit are replaced right away.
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

  /** The days that join get what is set for the first one, those that leave are as usual again. */
  function changeUntil(next: string) {
    if (next > until) {
      const joined = daysFrom(addDays(until, 1), daysBetween(until, next));
      if (Object.keys(day).length > 0) change(joined, { ...NOTHING, ...day });
    } else if (next < until) {
      change(daysFrom(addDays(next, 1), daysBetween(next, until)), NOTHING);
    }
    setUntil(next);
  }

  const choices = daysFrom(first, Math.max(PLAN_DAYS, daysBetween(first, last) + 1));
  return (
    <Sheet title={first === until ? longDay(first, language) : daysText(first, until, language)} onClose={onClose}>
      <Text style={styles.label}>{t('day.until')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.chips}>
        {choices.map((date) => (
          <Chip
            key={date}
            label={date === first ? t('day.onlyThis') : shortDay(date, language)}
            selected={date === until}
            onPress={() => changeUntil(date)}
          />
        ))}
      </ScrollView>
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
  // The chips run to the edge of the sheet.
  strip: { marginHorizontal: -spacing.xl, marginTop: spacing.s, flexGrow: 0 },
  chips: { gap: spacing.s, paddingHorizontal: spacing.xl },
  cards: { gap: spacing.m, marginTop: spacing.l },
}));
