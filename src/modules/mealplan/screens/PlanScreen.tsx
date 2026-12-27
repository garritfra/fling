import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Text, View, type LayoutRectangle } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MealPlanEntry, WithId } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { useDeviceValue } from '../../../core/deviceStorage';
import { Button } from '../../../ui/components';
import { showToast } from '../../../ui/messages';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useUndoBarLift } from '../../../ui/UndoBar';
import { useShoppingItems } from '../../shopping/api';
import { applyChanges, newEntryId, usePlanState } from '../api';
import {
  daysFilled,
  discardSuggestions,
  fill,
  keepSuggestions,
  moveEntry,
  nextSuggestion,
  withChanges,
  type PlanChange,
} from '../changes';
import { shortDay } from '../dates';
import { openDays, openSuggestions, type PlanState } from '../suggest';
import { dayMarks, daysText, entryName, movedText } from '../texts';
import { dayGroups, dishesToShop, hasEarlierDays, planLength, planWindow, type DayGroup } from '../view';
import { DishCard } from './DishCard';
import { usePlanDrag, type PlanDrag } from './drag';
import { PlanSheets, type Open } from './PlanSheets';

type Entry = WithId<MealPlanEntry>;

/**
 * The Plan tab: the days from today on with their dishes. One button fills the open days with
 * suggestions. They stay suggestions until someone keeps them. Everything else is said where it
 * differs: on a day or on a dish. A dish that is held can be dragged to another day.
 */
export function PlanScreen() {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { household, me, people } = useReadySession();
  const hid = household.id;
  const state = usePlanState(hid, people.filter((person) => !person.removedAt).length);
  const shopping = useShoppingItems(hid);
  const [open, setOpen] = useState<Open | null>(null);
  const [earlier, setEarlier] = useState(false);
  /** The last day of "Plan until". This device remembers it until that day has passed. */
  const [until, setUntil] = useDeviceValue(`fling:planUntil:${hid}`);
  const [footerHeight, setFooterHeight] = useState(0);
  // The bar already clears a little above the tab bar. Only what the buttons need on top of that.
  useUndoBarLift(Math.max(0, footerHeight - spacing.xl));
  const days = state ? planLength(state.today, until) : 0;
  const groups = state ? dayGroups(state, earlier, days) : [];
  const { drag, lifted, target } = usePlanDrag({
    find: (entryId) => state?.entries.find((entry) => entry.id === entryId),
    // A day that is shown, not past, and on which something is cooked.
    canDrop: (entry, date) =>
      date !== entry.date && groups.some((group) => group.first === date && !group.past && !group.day?.noMeal),
    onDrop: (entry, date) => {
      if (state) act(moveEntry(state, entry, date), movedText(state, entry, date, language));
    },
    onHold: (entry) => setOpen({ sheet: 'dish', entryId: entry.id }),
  });

  /** Applies what an action changes. With a message, it can be taken back. */
  function act(changes: PlanChange[], message?: string) {
    if (changes.length === 0) return;
    const undo = applyChanges(hid, changes, me.id, shopping.data);
    if (message) offerUndo(message, undo);
  }

  if (!state) return <SafeAreaView style={styles.screen} edges={['top']} />;

  // The button fills what the list shows.
  const window = planWindow(state.today, days);
  const toFill = state.dishes.length > 0 ? openDays(state, window).length : 0;
  const toShop = dishesToShop(state).length;
  // Leftovers belong to their dish: they are not counted on their own.
  const toKeep = openSuggestions(state).filter((entry) => !entry.leftoverOf).length;

  function suggestDishes() {
    if (!state) return;
    const changes = fill(state, window, () => newEntryId(hid));
    const count = daysFilled(changes);
    if (count === 0) showToast(t('plan.noneFits'), true);
    else act(changes, t('plan.filled', { count }));
  }

  function swap(entry: Entry) {
    if (!state) return;
    const changes = nextSuggestion(state, entry, () => newEntryId(hid));
    if (changes.length === 0) return showToast(t('plan.noOther'), true);
    const now = withChanges(state, changes).entries.find((candidate) => candidate.id === entry.id);
    act(changes, t('plan.undo.replaced', { name: entryName(state, now ?? entry, language) }));
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('module.mealplan')}</Text>
      </View>
      <View ref={(frame) => drag.setFrame(frame)} style={styles.frame} onLayout={drag.measure}>
        <ScrollView
          ref={(list) => drag.setList(list)}
          contentContainerStyle={styles.list}
          // In the browser, dragging itself holds the page still, and switching scrolling off moves the layout.
          scrollEnabled={Platform.OS === 'web' || lifted === null}
          scrollEventThrottle={16}
          onScroll={drag.onScroll}
          onContentSizeChange={drag.onContentSizeChange}
        >
          {state.dishes.length === 0 && <Text style={styles.hint}>{t('plan.noRecipes')}</Text>}
          {hasEarlierDays(state) && (
            <Pressable accessibilityRole="button" hitSlop={8} style={styles.earlier} onPress={() => setEarlier(!earlier)}>
              <Text style={styles.link}>{t(earlier ? 'plan.hideEarlier' : 'plan.showEarlier')}</Text>
            </Pressable>
          )}
          {groups.map((group) => (
            <Day
              key={group.first}
              state={state}
              group={group}
              drag={drag}
              lifted={lifted}
              target={target === group.first}
              onOpenDay={() => setOpen({ sheet: 'day', first: group.first, last: group.last })}
              onAdd={() => setOpen({ sheet: 'add', date: group.first })}
              onOpenDish={(entry) => setOpen({ sheet: 'dish', entryId: entry.id })}
              onSwap={swap}
            />
          ))}
          <Pressable accessibilityRole="button" hitSlop={8} style={styles.more} onPress={() => setOpen({ sheet: 'until' })}>
            <Text style={styles.link}>{t('plan.until', { day: shortDay(window[window.length - 1], language) })}</Text>
          </Pressable>
        </ScrollView>
      </View>

      <PlanFooter
        toFill={toFill}
        toShop={toShop}
        toKeep={toKeep}
        onSuggest={suggestDishes}
        onKeep={() => act(keepSuggestions(state), t('plan.kept', { count: toKeep }))}
        onDiscard={() => act(discardSuggestions(state), t('plan.discarded', { count: toKeep }))}
        onHeight={setFooterHeight}
      />
      <PlanSheets
        state={state}
        open={open}
        setOpen={setOpen}
        days={days}
        onUntil={setUntil}
        newId={() => newEntryId(hid)}
        act={act}
      />
    </SafeAreaView>
  );
}

/**
 * The buttons above the tab bar: what comes next. While suggestions are open, that is keeping or
 * discarding them. Then shopping for what is planned, and filling open days. Reports its height, also
 * when it has none.
 */
function PlanFooter({
  toFill,
  toShop,
  toKeep,
  onSuggest,
  onKeep,
  onDiscard,
  onHeight,
}: {
  /** Open days that can be filled. */
  toFill: number;
  /** Planned dishes that are not on the shopping list yet. */
  toShop: number;
  /** Suggestions nobody has kept yet. */
  toKeep: number;
  onSuggest: () => void;
  onKeep: () => void;
  onDiscard: () => void;
  onHeight: (height: number) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <View onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
      {toKeep > 0 && (
        <View style={[styles.footer, styles.deciding]}>
          <Button title={t('plan.keep', { count: toKeep })} style={styles.keep} onPress={onKeep} />
          <Button title={t('plan.discard')} variant="secondary" onPress={onDiscard} />
        </View>
      )}
      {toKeep === 0 && (toFill > 0 || toShop > 0) && (
        <View style={styles.footer}>
          {toFill > 0 && (
            <Button
              title={t('plan.suggest', { count: toFill })}
              variant={toShop > 0 ? 'secondary' : 'primary'}
              onPress={onSuggest}
            />
          )}
          {toShop > 0 && <Button title={t('nav.toShoppingList')} onPress={() => router.push('/plan-shopping')} />}
        </View>
      )}
    </View>
  );
}

function Day({
  state,
  group,
  drag,
  lifted,
  target,
  onOpenDay,
  onAdd,
  onOpenDish,
  onSwap,
}: {
  state: PlanState;
  group: DayGroup;
  drag: PlanDrag;
  /** The id of the dish that is being dragged, if any. */
  lifted: string | null;
  /** The dragged dish would land here. */
  target: boolean;
  onOpenDay: () => void;
  onAdd: () => void;
  onOpenDish: (entry: Entry) => void;
  onSwap: (entry: Entry) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { first, last, day, entries, past } = group;
  const isToday = first === state.today;
  const heading = [daysText(first, last, language), ...dayMarks(day, language)].join(' · ');
  // The list has to know where the day is, to tell which day a dragged dish is over.
  const place = (box: LayoutRectangle) => drag.setDay(first, box);

  return (
    <View
      style={[target && styles.target, entries.some((entry) => entry.id === lifted) && styles.above]}
      onLayout={(event) => place(event.nativeEvent.layout)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={heading}
        disabled={past}
        style={styles.dayHeading}
        onPress={onOpenDay}
      >
        <Text style={styles.dayText}>
          {isToday && <Text style={styles.today}>{t('plan.today')} · </Text>}
          {heading}
        </Text>
        {!past && <Ionicons name="chevron-forward" size={14} color={colors.muted} />}
      </Pressable>
      {entries.map((entry) => (
        <DishCard
          key={entry.id}
          state={state}
          entry={entry}
          drag={drag}
          lifted={entry.id === lifted}
          onOpen={() => onOpenDish(entry)}
          onSwap={() => onSwap(entry)}
        />
      ))}
      {entries.length === 0 && !day?.noMeal && (
        <Pressable accessibilityRole="button" style={styles.open} onPress={onAdd}>
          <Text style={styles.openText}>{t('plan.nothingPlanned')}</Text>
          <Ionicons name="add" size={20} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.m,
  },
  title: { flex: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  frame: { flex: 1 },
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  hint: { color: colors.muted, marginTop: spacing.s },
  earlier: { alignSelf: 'flex-start', marginTop: spacing.m },
  more: { alignSelf: 'flex-start', marginTop: spacing.xl },
  link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  dayHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingTop: spacing.l,
    paddingBottom: spacing.s,
  },
  dayText: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  today: { color: colors.primary },
  // Wider than the day, so that nothing in it moves.
  target: { backgroundColor: colors.tint, borderRadius: 10, marginHorizontal: -spacing.s, paddingHorizontal: spacing.s },
  // The day of the dish that is dragged, so that the dish is above the days after it.
  above: { zIndex: 1 },
  open: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    paddingHorizontal: spacing.m,
  },
  openText: { fontSize: 15, color: colors.muted },
  footer: {
    gap: spacing.s,
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  deciding: { flexDirection: 'row' },
  keep: { flex: 1 },
}));
