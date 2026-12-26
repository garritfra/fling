import { describe, expect, it } from 'vitest';
import type { MealPlanDay, MealPlanEntry, MealPlanRecipe, WithId } from '../../schema';
import {
  changeDays,
  cookForNextDay,
  cookForOneDay,
  daysFilled,
  discardSuggestions,
  fill,
  keepSuggestions,
  moveEntry,
  nextSuggestion,
  removeEntry,
  replaceDish,
  setAside,
  withChanges,
  type PlanChange,
} from '../../src/modules/mealplan/changes';
import { addDays, daysBetween, daysFrom, monthOf, shortDay } from '../../src/modules/mealplan/dates';
import { monthRuns, otherMonths, restAround, rhythmOf, seasonOf } from '../../src/modules/mealplan/rotation';
import {
  openDays,
  openSuggestions,
  planEntries,
  rankDishes,
  reasonFor,
  servingsOf,
  suggest,
  type Dish,
  type PlanState,
} from '../../src/modules/mealplan/suggest';
import { daysText, dayMarks, dishDetail, monthsText, movedText, reasonText, rhythmText } from '../../src/modules/mealplan/texts';
import { dayGroups, dishesToShop, hasEarlierDays, planLength, planWindow } from '../../src/modules/mealplan/view';

/** A Monday. */
const TODAY = '2026-06-15';
const day = (offset: number) => addDays(TODAY, offset);
const stamp = (ms: number) => ({ toMillis: () => ms }) as MealPlanEntry['createdAt'];

let counter = 0;
function entry(date: string, recipeId?: string, extra: Partial<MealPlanEntry> = {}): WithId<MealPlanEntry> {
  counter += 1;
  return { id: `e${counter}`, date, ...(recipeId && { recipeId }), createdAt: stamp(counter), createdBy: 'me', ...extra };
}

function dish(id: string, minutes?: number, createdAt = 0): Dish {
  return { id, name: id, minutes, createdAt };
}

function plan(partial: {
  dishes?: Dish[];
  entries?: WithId<MealPlanEntry>[];
  days?: Record<string, MealPlanDay>;
  facts?: Record<string, MealPlanRecipe>;
  householdSize?: number;
}): PlanState {
  return {
    today: TODAY,
    dishes: partial.dishes ?? [],
    entries: partial.entries ?? [],
    days: new Map(Object.entries(partial.days ?? {})),
    facts: new Map(Object.entries(partial.facts ?? {})),
    householdSize: partial.householdSize ?? 2,
  };
}

function ids() {
  let next = 0;
  return () => `new${++next}`;
}

const names = (state: PlanState, date: string, options?: Parameters<typeof rankDishes>[2]) =>
  rankDishes(state, date, options).map(({ dish: ranked }) => ranked.id);

describe('Days of the plan', () => {
  it('counts days across months and years', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysFrom('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(monthOf('2026-06-15')).toBe(6);
  });

  it('writes days the way both languages do', () => {
    expect(shortDay(TODAY, 'en')).toBe('Mon 15');
    expect(shortDay(TODAY, 'de')).toBe('Mo 15.');
    expect(daysText(TODAY, day(2), 'en')).toBe('Mon 15 – Wed 17');
    expect(daysText(TODAY, TODAY, 'de')).toBe('Mo 15.');
  });
});

describe('What the plan learns from cooking', () => {
  it('assumes four weeks until a dish was cooked three times', () => {
    expect(rhythmOf([], TODAY)).toEqual({ days: 28, source: 'default' });
    expect(rhythmOf([day(-30), day(-10)], TODAY)).toEqual({ days: 28, source: 'default' });
  });

  it('learns the usual gap, and one long break does not stretch it', () => {
    expect(rhythmOf([day(-28), day(-14), day(0)], TODAY)).toEqual({ days: 14, source: 'learned' });
    const withBreak = [day(-164), day(-150), day(-136), day(-14), day(0)];
    expect(rhythmOf(withBreak, TODAY)).toEqual({ days: 14, source: 'learned' });
  });

  it('only looks at the last year, and what the household set comes first', () => {
    expect(rhythmOf([day(-500), day(-493), day(-486)], TODAY)).toEqual({ days: 28, source: 'default' });
    expect(rhythmOf([day(-28), day(-14), day(0)], TODAY, { everyDays: 91 })).toEqual({ days: 91, source: 'set' });
  });

  it('learns a season once a dish was only cooked within half a year, a year after the first time', () => {
    const winters = ['2024-11-20', '2024-12-15', '2025-01-10', '2025-02-05', '2025-12-01'];
    expect(seasonOf(winters, TODAY)).toEqual({ restMonths: [4, 5, 6, 7, 8, 9], source: 'learned' });
    // Not yet a year.
    expect(seasonOf(['2025-11-20', '2025-12-15', '2026-01-10', '2026-02-05'], TODAY)).toBeUndefined();
    // Cooked all year.
    expect(seasonOf(['2025-01-10', '2025-04-10', '2025-08-10', '2025-11-10'], TODAY)).toBeUndefined();
    // Too few cookings to tell.
    expect(seasonOf(['2024-12-15', '2025-01-10', '2025-12-01'], TODAY)).toBeUndefined();
  });

  it('takes the months the household set, also "all year"', () => {
    const winters = ['2024-11-20', '2024-12-15', '2025-01-10', '2025-02-05', '2025-12-01'];
    expect(seasonOf(winters, TODAY, { restMonths: [] })).toEqual({ restMonths: [], source: 'set' });
    expect(seasonOf([], TODAY, { restMonths: [8, 6, 7] })).toEqual({ restMonths: [6, 7, 8], source: 'set' });
  });

  it('rests a dish around a month, also across the end of the year', () => {
    expect(restAround(7)).toEqual([6, 7, 8]);
    expect(restAround(1)).toEqual([1, 2, 12]);
    expect(restAround(7, [5, 6])).toEqual([5, 6, 7, 8]);
    expect(monthRuns([1, 2, 12])).toEqual([[12, 2]]);
    expect(monthRuns([3, 7, 8])).toEqual([[3, 3], [7, 8]]);
    expect(otherMonths([4, 5, 6, 7, 8, 9])).toEqual([1, 2, 3, 10, 11, 12]);
  });
});

describe('Suggestions', () => {
  it('puts what is longest overdue first, and new recipes between due and long overdue', () => {
    const state = plan({
      dishes: [dish('soup'), dish('pasta'), dish('curry'), dish('new')],
      // Default rhythm of 28 days: 30 days is just due, 90 days is long overdue.
      entries: [entry(day(-30), 'soup'), entry(day(-90), 'pasta'), entry(day(-10), 'curry')],
    });
    expect(names(state, TODAY)).toEqual(['pasta', 'new', 'soup', 'curry']);
    expect(rankDishes(state, TODAY).map(({ early }) => early)).toEqual([false, false, false, true]);
  });

  it('does not repeat a dish within a few days, even if nothing else is left', () => {
    const state = plan({ dishes: [dish('soup')], entries: [entry(day(-2), 'soup')] });
    expect(names(state, TODAY)).toEqual([]);
    expect(names(state, day(1))).toEqual(['soup']);
  });

  it('leaves out what is planned close by and what is never to be suggested', () => {
    const state = plan({
      dishes: [dish('soup'), dish('pasta'), dish('liver')],
      entries: [entry(day(2), 'soup')],
      facts: { liver: { never: true } },
    });
    expect(names(state, TODAY)).toEqual(['pasta']);
  });

  it('respects a rhythm of its own: a favourite every week is due again after a week', () => {
    const weekly = [entry(day(-21), 'pizza'), entry(day(-14), 'pizza'), entry(day(-7), 'pizza')];
    const state = plan({ dishes: [dish('pizza'), dish('soup')], entries: [...weekly, entry(day(-20), 'soup')] });
    expect(rankDishes(state, TODAY).map(({ dish: ranked, early }) => [ranked.id, early])).toEqual([
      ['pizza', false],
      ['soup', true],
    ]);
  });

  it('does not suggest a dish in the months it rests in, even if little else is left', () => {
    const state = plan({
      dishes: [dish('potato soup'), dish('salad')],
      entries: [entry(day(-10), 'salad')],
      facts: { 'potato soup': { restMonths: [5, 6, 7, 8] } },
    });
    expect(names(state, TODAY)).toEqual(['salad']);
    // In autumn it is its turn again.
    expect(names(state, '2026-10-05')).toEqual(['salad', 'potato soup']);
  });

  it('only takes quick dishes on a day with little time', () => {
    const state = plan({
      dishes: [dish('roast', 120), dish('omelette', 15), dish('unknown')],
      days: { [TODAY]: { littleTime: true } },
    });
    expect(names(state, TODAY)).toEqual(['omelette']);
    // Without anything to tell them apart, the order is by name: the same plan gives the same suggestions.
    expect(names(state, day(1))).toEqual(['omelette', 'roast', 'unknown']);
  });

  it('fills the open days, each dish once', () => {
    const state = plan({
      dishes: [dish('a', 20, 1), dish('b', 20, 2), dish('c', 20, 3)],
      entries: [entry(day(1), undefined, { title: 'Eating out' })],
      days: { [day(2)]: { noMeal: true } },
    });
    const open = openDays(state, planWindow(TODAY));
    expect(open).toEqual([day(0), day(3), day(4), day(5), day(6)]);
    expect(suggest(state, open)).toEqual([
      { kind: 'dish', date: day(0), recipeId: 'a' },
      { kind: 'dish', date: day(3), recipeId: 'b' },
      { kind: 'dish', date: day(4), recipeId: 'c' },
    ]);
  });

  it('eats leftovers on a day with little time if the dish of the day before keeps', () => {
    const state = plan({
      dishes: [dish('chili', 60, 1), dish('omelette', 15, 2)],
      days: { [day(1)]: { littleTime: true } },
      facts: { chili: { keeps: true } },
    });
    expect(suggest(state, [day(0), day(1)])).toEqual([
      { kind: 'dish', date: day(0), recipeId: 'chili' },
      { kind: 'leftovers', date: day(1), of: { date: day(0) } },
    ]);
  });

  it('prefers a dish that keeps when two days with little time follow each other', () => {
    const state = plan({
      dishes: [dish('omelette', 15, 1), dish('dal', 25, 2)],
      days: { [day(0)]: { littleTime: true }, [day(1)]: { littleTime: true } },
      facts: { dal: { keeps: true } },
    });
    expect(suggest(state, [day(0), day(1)])).toEqual([
      { kind: 'dish', date: day(0), recipeId: 'dal' },
      { kind: 'leftovers', date: day(1), of: { date: day(0) } },
    ]);
  });

  it('does not stretch a dish that is on the shopping list already', () => {
    const chili = entry(day(0), 'chili', { shoppedAt: stamp(1), servings: 2 });
    const state = plan({
      dishes: [dish('chili', 60), dish('omelette', 15)],
      entries: [chili],
      days: { [day(1)]: { littleTime: true } },
      facts: { chili: { keeps: true } },
    });
    expect(suggest(state, [day(1)])).toEqual([{ kind: 'dish', date: day(1), recipeId: 'omelette' }]);
  });

  it('says why a dish is in the plan', () => {
    const weekly = [entry(day(-21), 'pizza'), entry(day(-14), 'pizza'), entry(day(-7), 'pizza')];
    const state = plan({
      dishes: [dish('pizza'), dish('soup'), dish('pasta'), dish('curry'), dish('new'), dish('stew')],
      entries: [
        ...weekly,
        entry(day(-35), 'soup'),
        entry('2026-02-10', 'pasta'),
        entry(day(-5), 'curry'),
        entry('2025-12-10', 'stew'),
      ],
      facts: { stew: { restMonths: [3, 4, 5] } },
    });
    expect(reasonFor(state, 'new', TODAY)).toEqual({ kind: 'new' });
    expect(reasonFor(state, 'pizza', TODAY)).toEqual({ kind: 'rhythm', days: 7 });
    expect(reasonFor(state, 'soup', TODAY)).toEqual({ kind: 'ago', days: 35 });
    expect(reasonFor(state, 'pasta', TODAY)).toEqual({ kind: 'since', month: 2 });
    expect(reasonFor(state, 'curry', TODAY)).toEqual({ kind: 'early', days: 5 });
    expect(reasonFor(state, 'stew', TODAY)).toEqual({ kind: 'season' });
  });

  it('cooks for the people of the day and of the day that eats the leftovers', () => {
    const chili = entry(day(4), 'chili');
    const state = plan({
      entries: [chili, entry(day(5), undefined, { leftoverOf: chili.id })],
      days: { [day(4)]: { people: 6 } },
    });
    expect(servingsOf(state, chili)).toBe(8);
    // Once it is on the shopping list, the amount stays what was shopped for.
    expect(servingsOf(state, { ...chili, servings: 4 })).toBe(4);
  });
});

describe('Changes to the plan', () => {
  const added = (changes: PlanChange[]) =>
    changes.flatMap((change) => (change.type === 'add' ? [[change.entry.date, change.entry.recipeId ?? change.entry.leftoverOf]] : []));
  const removed = (changes: PlanChange[]) => changes.flatMap((change) => (change.type === 'remove' ? [change.entry.id] : []));

  it('fills open days with suggestions, leftovers point to the dish of the day before', () => {
    const state = plan({
      dishes: [dish('chili', 60, 1), dish('omelette', 15, 2)],
      days: { [day(1)]: { littleTime: true } },
      facts: { chili: { keeps: true } },
    });
    const changes = fill(state, [day(0), day(1), day(2)], ids());
    expect(changes).toEqual([
      { type: 'add', id: 'new1', entry: { date: day(0), recipeId: 'chili', suggested: true } },
      { type: 'add', id: 'new2', entry: { date: day(1), leftoverOf: 'new1', suggested: true } },
      { type: 'add', id: 'new3', entry: { date: day(2), recipeId: 'omelette', suggested: true } },
    ]);
    expect(daysFilled(changes)).toBe(3);
  });

  it('takes suggestions off days on which nothing is cooked, and keeps what someone chose', () => {
    const suggested = entry(day(1), 'soup', { suggested: true });
    const chosen = entry(day(2), 'pasta');
    const state = plan({ dishes: [dish('soup'), dish('pasta')], entries: [suggested, chosen] });
    const changes = changeDays(state, [day(1), day(2)], { noMeal: true }, ids());
    expect(removed(changes)).toEqual([suggested.id]);
    expect(added(changes)).toEqual([]);
    expect(withChanges(state, changes).days.get(day(2))).toEqual({ noMeal: true });
  });

  it('replaces a suggestion that takes too long for a day with little time', () => {
    const roast = entry(day(1), 'roast', { suggested: true });
    const state = plan({ dishes: [dish('roast', 120), dish('omelette', 15)], entries: [roast] });
    const changes = changeDays(state, [day(1)], { littleTime: true }, ids());
    expect(removed(changes)).toEqual([roast.id]);
    expect(added(changes)).toEqual([[day(1), 'omelette']]);
  });

  it('leaves a quick suggestion where it is', () => {
    const omelette = entry(day(1), 'omelette', { suggested: true });
    const state = plan({ dishes: [dish('roast', 120), dish('omelette', 15)], entries: [omelette] });
    const changes = changeDays(state, [day(1)], { littleTime: true }, ids());
    expect(changes).toEqual([{ type: 'day', date: day(1), before: undefined, after: { littleTime: true } }]);
  });

  it('takes a dish off the shopping list again if more people eat', () => {
    const chili = entry(day(4), 'chili', { shoppedAt: stamp(1), servings: 2 });
    const state = plan({ dishes: [dish('chili')], entries: [chili] });
    const changes = changeDays(state, [day(4)], { people: 6 }, ids());
    expect(changes).toContainEqual({ type: 'unshop', entryId: chili.id });
    expect(servingsOf(withChanges(state, changes), withChanges(state, changes).entries[0])).toBe(6);
    // Setting the same again changes nothing about what was shopped.
    const again = changeDays(withChanges(state, changes), [day(4)], { people: 6, littleTime: true }, ids());
    expect(again.filter((change) => change.type === 'unshop')).toEqual([]);
  });

  it('removes a setting that is taken back, so that a day without anything set is not stored', () => {
    const state = plan({ days: { [day(1)]: { people: 6, littleTime: true } } });
    const changes = changeDays(state, [day(1)], { people: null, littleTime: null }, ids());
    expect(changes).toEqual([{ type: 'day', date: day(1), before: { people: 6, littleTime: true }, after: {} }]);
  });

  it('cooks for the next day: leftovers, a suggestion makes room, and the plan remembers that it keeps', () => {
    const chili = entry(day(0), 'chili');
    const suggested = entry(day(1), 'soup', { suggested: true });
    const state = plan({ dishes: [dish('chili'), dish('soup')], entries: [chili, suggested] });
    const changes = cookForNextDay(state, chili, 'left');
    expect(changes).toEqual([
      { type: 'add', id: 'left', entry: { date: day(1), leftoverOf: chili.id } },
      { type: 'remove', entry: suggested },
      { type: 'facts', recipeId: 'chili', before: undefined, after: { keeps: true } },
    ]);
    const after = withChanges(state, changes);
    expect(servingsOf(after, chili)).toBe(4);
    expect(removed(cookForOneDay(after, chili))).toEqual(['left']);
  });

  it('removes leftovers with their dish, and a dish without its leftovers needs shopping again', () => {
    const chili = entry(day(0), 'chili', { shoppedAt: stamp(1), servings: 4 });
    const leftovers = entry(day(1), undefined, { leftoverOf: chili.id });
    const state = plan({ dishes: [dish('chili')], entries: [chili, leftovers] });
    expect(removeEntry(state, chili)).toEqual([
      { type: 'remove', entry: chili },
      { type: 'unshop', entryId: chili.id },
      { type: 'remove', entry: leftovers },
    ]);
    expect(removeEntry(state, leftovers)).toEqual([
      { type: 'remove', entry: leftovers },
      { type: 'unshop', entryId: chili.id },
      { type: 'update', entry: chili, fields: { shoppedAt: null, servings: null } },
    ]);
  });

  it('moves a dish together with its leftovers', () => {
    const chili = entry(day(0), 'chili');
    const leftovers = entry(day(1), undefined, { leftoverOf: chili.id });
    const state = plan({ entries: [chili, leftovers] });
    const after = withChanges(state, moveEntry(state, chili, day(1)));
    expect(after.entries.map(({ date }) => date)).toEqual([day(1), day(2)]);
  });

  it('trades places if the other day has one dish, and keeps a suggestion that is moved', () => {
    const curry = entry(day(4), 'curry', { suggested: true });
    const chili = entry(day(1), 'chili', { suggested: true });
    const leftovers = entry(day(2), undefined, { leftoverOf: chili.id, suggested: true });
    const state = plan({ dishes: [dish('curry'), dish('chili')], entries: [curry, chili, leftovers] });
    const changes = moveEntry(state, curry, day(1));
    const after = withChanges(state, changes);
    expect(after.entries.map(({ id, date }) => [id, date])).toEqual([
      [curry.id, day(1)],
      [chili.id, day(4)],
      [leftovers.id, day(5)],
    ]);
    // The dish someone moved is planned. The one that made room is still a suggestion.
    expect(openSuggestions(after).map(({ id }) => id)).toEqual([chili.id, leftovers.id]);
    expect(movedText(state, curry, day(1), 'en')).toBe('curry and chili traded places');
    expect(movedText(state, curry, day(3), 'en')).toBe(`curry moved to ${shortDay(day(3), 'en')}`);
    expect(moveEntry(state, curry, day(4))).toEqual([]);
  });

  it('takes a dish off the shopping list if it moves to a day with other people', () => {
    const curry = entry(day(1), 'curry', { shoppedAt: stamp(1), servings: 2 });
    const state = plan({ dishes: [dish('curry')], entries: [curry], days: { [day(3)]: { people: 6 } } });
    expect(moveEntry(state, curry, day(2))).toEqual([{ type: 'update', entry: curry, fields: { date: day(2) } }]);
    expect(moveEntry(state, curry, day(3))).toEqual([
      { type: 'update', entry: curry, fields: { date: day(3) } },
      { type: 'unshop', entryId: curry.id },
      { type: 'update', entry: curry, fields: { shoppedAt: null, servings: null } },
    ]);
  });

  it('keeps or discards the suggestions from today on, and nothing else', () => {
    const chili = entry(day(0), 'chili', { suggested: true });
    const leftovers = entry(day(1), undefined, { leftoverOf: chili.id, suggested: true });
    const chosen = entry(day(2), 'pasta');
    const shopped = entry(day(3), 'soup', { suggested: true, shoppedAt: stamp(1) });
    const state = plan({ dishes: [dish('chili'), dish('pasta'), dish('soup')], entries: [chili, leftovers, chosen, shopped] });
    expect(openSuggestions(state).map(({ id }) => id)).toEqual([chili.id, leftovers.id]);
    expect(openSuggestions(withChanges(state, keepSuggestions(state)))).toEqual([]);
    expect(withChanges(state, keepSuggestions(state)).entries).toHaveLength(4);
    expect(discardSuggestions(state)).toEqual([
      { type: 'remove', entry: chili },
      { type: 'remove', entry: leftovers },
    ]);
  });

  it('puts the next suggestion in the place of one, in the order of the plan, and begins again after the last', () => {
    const first = entry(day(0), 'a', { suggested: true });
    const state = plan({ dishes: [dish('a', 20, 1), dish('b', 20, 2), dish('c', 20, 3)], entries: [first, entry(day(1), 'c')] });
    // "c" is planned for tomorrow, so it is not offered for today.
    const second = withChanges(state, nextSuggestion(state, first, ids()));
    expect(second.entries[0]).toMatchObject({ id: first.id, recipeId: 'b', suggested: true });
    const third = withChanges(second, nextSuggestion(second, second.entries[0], ids()));
    expect(third.entries[0]).toMatchObject({ recipeId: 'a', suggested: true });
    const alone = plan({ dishes: [dish('a')], entries: [first] });
    expect(nextSuggestion(alone, first, ids())).toEqual([]);
  });

  it('gives a day that ate the leftovers of a replaced suggestion a suggestion of its own', () => {
    const chili = entry(day(0), 'chili', { suggested: true });
    const leftovers = entry(day(1), undefined, { leftoverOf: chili.id, suggested: true });
    const state = plan({
      dishes: [dish('chili', 30, 1), dish('omelette', 15, 2), dish('shakshuka', 25, 3)],
      entries: [chili, leftovers],
      days: { [day(0)]: { littleTime: true }, [day(1)]: { littleTime: true } },
      facts: { chili: { keeps: true } },
    });
    const changes = nextSuggestion(state, chili, ids());
    expect(removed(changes)).toEqual([leftovers.id]);
    expect(added(changes)).toEqual([[day(1), 'shakshuka']]);
    expect(withChanges(state, changes).entries[0]).toMatchObject({ recipeId: 'omelette' });
  });

  it('keeps a suggestion that is cooked for two days', () => {
    const chili = entry(day(0), 'chili', { suggested: true });
    const state = plan({ dishes: [dish('chili')], entries: [chili] });
    expect(openSuggestions(withChanges(state, cookForNextDay(state, chili, 'new1')))).toEqual([]);
  });

  it('puts another dish or a few words in the place of an entry', () => {
    const soup = entry(day(0), 'soup', { suggested: true });
    const state = plan({ dishes: [dish('soup'), dish('pasta')], entries: [soup] });
    const [pasta] = withChanges(state, replaceDish(state, soup, { recipeId: 'pasta' })).entries;
    expect(pasta).toMatchObject({ id: soup.id, recipeId: 'pasta' });
    expect(pasta.suggested).toBeUndefined();
    const [out] = withChanges(state, replaceDish(state, soup, { title: 'Eating out' })).entries;
    expect(out).toMatchObject({ id: soup.id, title: 'Eating out' });
    expect(out.recipeId).toBeUndefined();
  });

  it('"not at this time of year" rests the dish around the month and suggests the next one', () => {
    const soup = entry(day(0), 'potato soup', { suggested: true });
    const state = plan({ dishes: [dish('potato soup'), dish('salad')], entries: [soup] });
    const changes = setAside(state, soup, false);
    expect(changes[0]).toEqual({ type: 'facts', recipeId: 'potato soup', before: undefined, after: { restMonths: [5, 6, 7] } });
    const after = withChanges(state, changes);
    expect(after.entries[0]).toMatchObject({ id: soup.id, recipeId: 'salad', suggested: true });
    // It stays away for the rest of the season, and comes back after it.
    expect(names(after, day(20))).not.toContain('potato soup');
    expect(names(after, '2026-09-10')).toContain('potato soup');
  });

  it('"don\'t suggest it again" removes the dish if nothing else fits', () => {
    const liver = entry(day(0), 'liver', { suggested: true });
    const state = plan({ dishes: [dish('liver')], entries: [liver] });
    const changes = setAside(state, liver, true);
    expect(changes).toEqual([
      { type: 'facts', recipeId: 'liver', before: undefined, after: { never: true } },
      { type: 'remove', entry: liver },
    ]);
  });
  it('fills a span of its own, e.g. Wednesday to Wednesday, and leaves the days around it alone', () => {
    const dishes = Array.from({ length: 10 }, (_, index) => dish(`d${index}`, 20, index));
    const eatingOut = entry(day(4), undefined, { title: 'Eating out' });
    const state = plan({ dishes, entries: [eatingOut], days: { [day(5)]: { noMeal: true } } });
    const span = daysFrom(day(2), 8);
    const changes = fill(state, span, ids());
    expect(daysFilled(changes)).toBe(6);
    const after = withChanges(state, changes);
    const planned = after.entries.map((planned) => planned.date).sort();
    expect(planned).toEqual([day(2), day(3), day(4), day(6), day(7), day(8), day(9)]);
    expect(after.entries.filter((planned) => planned.date === day(4))).toEqual([eatingOut]);
  });
});

describe('The Plan tab', () => {
  it('shows a week from today, and days without cooking in a row as one', () => {
    const state = plan({ days: { [day(3)]: { noMeal: true }, [day(4)]: { noMeal: true }, [day(5)]: { noMeal: true } } });
    expect(dayGroups(state).map(({ first, last }) => [first, last])).toEqual([
      [day(0), day(0)],
      [day(1), day(1)],
      [day(2), day(2)],
      [day(3), day(5)],
      [day(6), day(6)],
    ]);
  });

  it('shows earlier days only when asked, and later days that already have a dish', () => {
    const state = plan({ entries: [entry(day(-3), 'soup'), entry(day(-40), 'soup'), entry(day(9), 'pasta')] });
    expect(hasEarlierDays(state)).toBe(true);
    const shown = dayGroups(state).map(({ first }) => first);
    expect(shown).toEqual([...planWindow(TODAY), day(9)]);
    const withEarlier = dayGroups(state, true);
    expect(withEarlier[0]).toMatchObject({ first: day(-3), past: true });
    expect(withEarlier).toHaveLength(9);
  });

  it('shows more days when asked, without repeating later days that have a dish', () => {
    const state = plan({ entries: [entry(day(9), 'pasta')] });
    expect(planWindow(TODAY, 14)).toEqual(daysFrom(TODAY, 14));
    expect(dayGroups(state, false, 14).map(({ first }) => first)).toEqual(daysFrom(TODAY, 14));
  });

  it('forgets a suggestion nobody kept once its day has passed, with its leftovers', () => {
    const ignored = entry(day(-2), 'soup', { suggested: true });
    const itsLeftovers = entry(day(-1), undefined, { leftoverOf: ignored.id, suggested: true });
    const kept = entry(day(-3), 'pasta');
    const shopped = entry(day(-4), 'chili', { suggested: true, shoppedAt: stamp(1) });
    const today = entry(day(0), 'curry', { suggested: true });
    expect(planEntries([ignored, itsLeftovers, kept, shopped, today], TODAY)).toEqual([kept, shopped, today]);
  });

  it('shows a week, or up to the day chosen with "Plan until" while that day is ahead', () => {
    expect(planLength(TODAY, null)).toBe(7);
    expect(planLength(TODAY, undefined)).toBe(7);
    expect(planLength(TODAY, day(11))).toBe(12);
    expect(planLength(TODAY, day(0))).toBe(1);
    // Passed, out of reach, or not a day at all.
    expect(planLength(TODAY, day(-1))).toBe(7);
    expect(planLength(TODAY, day(28))).toBe(7);
    expect(planLength(TODAY, 'soon')).toBe(7);
  });

  it('shops for the dishes from today on that are not on the list yet', () => {
    const soup = entry(day(0), 'soup');
    const state = plan({
      dishes: [dish('soup'), dish('pasta')],
      entries: [
        entry(day(-1), 'pasta'),
        soup,
        entry(day(1), undefined, { leftoverOf: soup.id }),
        entry(day(2), undefined, { title: 'Eating out' }),
        entry(day(3), 'pasta', { shoppedAt: stamp(1) }),
        entry(day(4), 'deleted'),
        // Still a suggestion: kept or discarded first.
        entry(day(5), 'pasta', { suggested: true }),
      ],
    });
    expect(dishesToShop(state)).toEqual([soup]);
  });

  it('says below a suggestion why it is there, and below a planned dish what matters for cooking', () => {
    const chili = entry(day(1), 'chili', { suggested: true });
    const state = plan({
      dishes: [dish('chili', 30), dish('soup', 45)],
      entries: [
        chili,
        entry(day(2), undefined, { leftoverOf: chili.id }),
        entry(day(3), 'soup', { suggested: true }),
        entry(day(4), 'soup'),
        entry(day(-2), 'soup', { suggested: true }),
      ],
      days: { [day(1)]: { littleTime: true } },
    });
    const line = (index: number) => {
      const shown = state.entries[index];
      return dishDetail(state, shown, state.dishes.find(({ id }) => id === shown.recipeId), 'en');
    };
    // Little time: how long it takes, and that it feeds the next day. For the people of both days.
    expect(line(0)).toBe('30 min · also for Wednesday · for 4');
    // A suggestion: why. The reason looks at the cooking before it.
    expect(line(2)).toBe('Cooked only 5 days ago · for 2');
    // Chosen by someone: nothing to explain, only for how many. Already cooked: nothing at all.
    expect(line(3)).toBe('For 2');
    expect(line(4)).toBe('');
    expect(dishDetail(state, { ...chili, suggested: undefined }, state.dishes[0], 'en')).toBe('For 4 · 30 min · also for Wednesday');
    expect(dishDetail(state, { ...chili, shoppedAt: stamp(1) }, state.dishes[0], 'en')).toBe('On the shopping list');
  });

  it('says in words what is different, how often and when', () => {
    expect(dayMarks({ people: 6, littleTime: true }, 'en')).toEqual(['6 people', 'little time']);
    expect(dayMarks({ noMeal: true, people: 6 }, 'de')).toEqual(['nichts zu kochen']);
    expect(rhythmText(7, 'en')).toBe('About every week');
    expect(rhythmText(14, 'de')).toBe('Etwa alle 2 Wochen');
    expect(rhythmText(91, 'en')).toBe('About every 3 months');
    expect(monthsText([1, 2, 12], 'en')).toBe('December to February');
    expect(monthsText([3, 7, 8], 'de')).toBe('März und Juli bis August');
    expect(reasonText({ kind: 'since', month: 2 }, 'en')).toBe('Not cooked since February');
    expect(reasonText({ kind: 'ago', days: 35 }, 'de')).toBe('Vor 5 Wochen gekocht');
  });
});
