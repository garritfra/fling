import { router } from 'expo-router';
import type { MealPlanEntry, WithId } from '../../../../schema';
import { translators, type Language } from '../../../i18n/core';
import { Card, Row, Section, SwitchRow } from '../../../ui/components';
import { afterClosing, Sheet } from '../../../ui/sheets';
import { cookForNextDay, cookForOneDay, moveEntry, removeEntry, replaceDish, setAside, withChanges, type PlanChange } from '../changes';
import { addDays, longDay, monthOf, weekdayLong } from '../dates';
import { restAround } from '../rotation';
import { leftoversOf, rankDishes, reasonFor, standingOf, type PlanState } from '../suggest';
import { formatDuration, monthsText, reasonText } from '../texts';

/** How many other dishes are offered right away. Everything else is one tap further, in the search. */
const ALTERNATIVES = 3;

/**
 * Everything about one dish in the plan: something else instead, how long it lasts, another day, and
 * what the plan should remember about it. Each of these is one tap and can be taken back.
 */
export function DishSheet({
  state,
  entry,
  language,
  newId,
  act,
  onSearch,
  onClose,
}: {
  state: PlanState;
  entry: WithId<MealPlanEntry>;
  language: Language;
  newId: () => string;
  act: (changes: PlanChange[], message?: string) => void;
  /** Opens the search to put another dish in its place. */
  onSearch: () => void;
  onClose: () => void;
}) {
  const t = translators[language];
  const source = entry.leftoverOf ? state.entries.find((other) => other.id === entry.leftoverOf) : undefined;
  const dish = state.dishes.find((candidate) => candidate.id === (source ?? entry).recipeId);
  const name = dish?.name ?? (source ?? entry).title ?? t('plan.recipeGone');
  const past = entry.date < state.today;

  /** The sheet closes, and the plan says what happened. */
  function done(changes: PlanChange[], message: string) {
    onClose();
    act(changes, message);
  }
  // Last and set apart, as everywhere.
  const remove = (
    <Card>
      <Row
        title={t('common.remove')}
        icon="trash-outline"
        tone="danger"
        onPress={() => done(removeEntry(state, entry), t('plan.undo.removed', { name }))}
      />
    </Card>
  );

  if (entry.leftoverOf) {
    return (
      <Sheet title={t('plan.leftovers', { name })} subtitle={longDay(entry.date, language)} onClose={onClose}>
        {remove}
      </Sheet>
    );
  }

  const recipeId = entry.recipeId;
  const next = addDays(entry.date, 1);
  const lasts = leftoversOf(state, entry.id).length > 0;
  // Ranked as if this dish was not planned, so that its own day does not stand in the way.
  const without = withChanges(state, [{ type: 'remove', entry }]);
  const alternatives = past
    ? []
    : rankDishes(without, entry.date, { exclude: new Set(recipeId ? [recipeId] : []) }).slice(0, ALTERNATIVES);
  const rest = recipeId
    ? restAround(monthOf(entry.date), standingOf(state, recipeId, entry.date, entry.id).season?.restMonths)
    : [];

  function nextDay(on: boolean) {
    const changes = on ? cookForNextDay(state, entry, newId()) : cookForOneDay(state, entry);
    // The switch takes itself back, but not a suggestion that made room for the leftovers.
    const madeRoom = changes.some((change) => change.type === 'remove' && change.entry.leftoverOf !== entry.id);
    act(changes, madeRoom ? t('day.adjusted') : undefined);
  }

  return (
    <Sheet title={name} subtitle={longDay(entry.date, language)} onClose={onClose}>
      <Section title={t('dishSheet.else')}>
        <Card>
          {alternatives.map(({ dish: other }) => (
            <Row
              key={other.id}
              title={other.name}
              detail={[
                reasonText(reasonFor(without, other.id, entry.date), language),
                other.minutes ? formatDuration(other.minutes) : undefined,
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => done(replaceDish(state, entry, { recipeId: other.id }), t('plan.undo.replaced', { name: other.name }))}
            />
          ))}
          <Row title={t('dishSheet.search')} icon="search" chevron onPress={onSearch} />
        </Card>
      </Section>

      {/* A day that has passed can only be set right: what was cooked instead, or nothing. */}
      {!past && (
        <Section title={t('dishSheet.this')}>
          <Card>
            {recipeId && (
              <SwitchRow
                title={t('dishSheet.nextDay')}
                detail={t('dishSheet.nextDayText', { day: weekdayLong(next, language) })}
                value={lasts}
                onChange={nextDay}
              />
            )}
            <Row
              title={t('dishSheet.move', { day: weekdayLong(next, language) })}
              icon="arrow-forward"
              onPress={() => done(moveEntry(state, entry, next), t('plan.undo.moved', { name, day: weekdayLong(next, language) }))}
            />
          </Card>
        </Section>
      )}

      {recipeId && dish && (
        <Section title={t('dishSheet.future')}>
          <Card>
            {!past && (
              <Row
                title={t('dishSheet.rest')}
                detail={t('dishSheet.restText', { months: monthsText(rest, language) })}
                icon="snow-outline"
                onPress={() => done(setAside(state, entry, false), t('plan.undo.rests', { name }))}
              />
            )}
            {!past && (
              <Row
                title={t('dishSheet.never')}
                detail={t('dishSheet.neverText')}
                icon="eye-off-outline"
                onPress={() => done(setAside(state, entry, true), t('plan.undo.never', { name }))}
              />
            )}
            <Row
              title={t('dishSheet.about')}
              icon="options-outline"
              chevron
              onPress={() => {
                onClose();
                afterClosing(() => router.push({ pathname: '/plan-dish/[id]', params: { id: recipeId } }));
              }}
            />
          </Card>
        </Section>
      )}
      {remove}
    </Sheet>
  );
}
