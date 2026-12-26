import type { MealPlanDay, MealPlanEntry, WithId } from '../../../schema';
import { translators, type Language } from '../../i18n/core';
import { dishOn } from './changes';
import { formatDuration } from '../recipes/duration';
import { dayOfMonth, monthName, monthOf, shortDay, weekdayLong, weekdayShort } from './dates';
import { monthRuns } from './rotation';
import { isSuggestion, leftoversOf, reasonFor, servingsOf, type Dish, type PlanState, type Reason, type Standing } from './suggest';

/** The words of the plan that are put together from parts. */

/** "About every 2 weeks" */
export function rhythmText(days: number, language: Language): string {
  const t = translators[language];
  if (days < 5) return t('plan.every.days', { count: days });
  if (days < 45) return t('plan.every.weeks', { count: Math.max(1, Math.round(days / 7)) });
  return t('plan.every.months', { count: Math.max(1, Math.round(days / 30)) });
}

export function reasonText(reason: Reason, language: Language): string {
  const t = translators[language];
  switch (reason.kind) {
    case 'new':
      return t('plan.reason.new');
    case 'early':
      return t('plan.reason.early', { count: reason.days });
    case 'season':
      return t('plan.reason.season');
    case 'rhythm':
      return rhythmText(reason.days, language);
    case 'since':
      return t('plan.reason.since', { month: monthName(reason.month, language) });
    case 'ago':
      return reason.days < 14
        ? t('plan.reason.daysAgo', { count: reason.days })
        : t('plan.reason.weeksAgo', { count: Math.round(reason.days / 7) });
  }
}

/** When a dish was last cooked, for lists to choose from. */
export function lastCookedText(standing: Pick<Standing, 'last' | 'since'>, language: Language): string {
  const { last, since } = standing;
  if (last === undefined || since === undefined) return reasonText({ kind: 'new' }, language);
  return reasonText(since >= 56 ? { kind: 'since', month: monthOf(last) } : { kind: 'ago', days: since }, language);
}

/** "December to February", "March and July to August" */
export function monthsText(months: readonly number[], language: Language): string {
  const t = translators[language];
  const runs = monthRuns(months).map(([from, to]) =>
    from === to ? monthName(from, language) : t('plan.range', { from: monthName(from, language), to: monthName(to, language) }),
  );
  return runs.length > 1 ? `${runs.slice(0, -1).join(', ')}${t('common.and')}${runs.at(-1)}` : (runs[0] ?? '');
}

/** "Mon 11 – Wed 13", for several days in a row with the same heading. */
export function daysText(first: string, last: string, language: Language): string {
  if (first === last) return shortDay(first, language);
  const dot = language === 'de' ? '.' : '';
  return `${weekdayShort(first, language)} ${dayOfMonth(first)}${dot} – ${weekdayShort(last, language)} ${dayOfMonth(last)}${dot}`;
}

/** What is different about a day, for its heading: "6 people · little time". */
export function dayMarks(day: MealPlanDay | undefined, language: Language): string[] {
  const t = translators[language];
  if (day?.noMeal) return [t('plan.noMeal')];
  return [
    ...(day?.people ? [t('plan.people', { count: day.people })] : []),
    ...(day?.littleTime ? [t('plan.littleTime')] : []),
  ];
}

/** What an entry is called: its recipe, its free text, or for leftovers the dish they are of. */
export function entryName(state: PlanState, entry: WithId<MealPlanEntry>, language: Language): string {
  const source = entry.leftoverOf ? state.entries.find((other) => other.id === entry.leftoverOf) : entry;
  const dish = state.dishes.find((candidate) => candidate.id === source?.recipeId);
  return dish?.name ?? source?.title ?? translators[language]('plan.recipeGone');
}

/** What "Undo" says after a dish went to `date`: where it is now, or which dish it traded places with. */
export function movedText(state: PlanState, entry: WithId<MealPlanEntry>, date: string, language: Language): string {
  const t = translators[language];
  const name = entryName(state, entry, language);
  const other = dishOn(state, date);
  return other
    ? t('plan.undo.traded', { name, other: entryName(state, other, language) })
    : t('plan.undo.moved', { name, day: shortDay(date, language) });
}

/**
 * The line below a dish in the plan. A suggestion says why it is there, which helps to decide. A planned
 * dish says what matters for cooking: for how many, and on a day with little time how long it takes. Once
 * it is on the shopping list, that is what matters. `dish`: its recipe, if it has one that still exists.
 * Days that have passed say nothing.
 */
export function dishDetail(state: PlanState, entry: WithId<MealPlanEntry>, dish: Dish | undefined, language: Language): string {
  const t = translators[language];
  if (entry.date < state.today) return '';
  if (entry.shoppedAt) return t('plan.onList');
  const littleTime = state.days.get(entry.date)?.littleTime === true;
  const [leftover] = leftoversOf(state, entry.id);
  const count = entry.recipeId ? servingsOf(state, entry) : undefined;
  const facts: string[] = [];
  // On a day with little time, how long it takes says more than when it was last cooked.
  if (littleTime && dish?.minutes) facts.push(formatDuration(dish.minutes));
  if (leftover) facts.push(t('plan.enoughFor', { day: weekdayLong(leftover.date, language) }));
  if (!isSuggestion(entry)) return [...(count ? [t('plan.servingsForFirst', { count })] : []), ...facts].join(' · ');
  if (facts.length === 0 && dish) facts.push(reasonText(reasonFor(state, dish.id, entry.date, entry.id), language));
  return [...facts, ...(count ? [t('plan.servingsFor', { count })] : [])].join(' · ');
}

export { formatDuration };
