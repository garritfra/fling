import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MealPlanEntry, WithId } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button } from '../../../ui/components';
import { showToast } from '../../../ui/messages';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useUndoBarLift } from '../../../ui/UndoBar';
import { useShoppingItems } from '../../shopping/api';
import { applyChanges, newEntryId, usePlanState } from '../api';
import { daysFilled, fill, type PlanChange } from '../changes';
import { openDays, servingsOf, type PlanState } from '../suggest';
import { dayMarks, daysText, dishDetail } from '../texts';
import { MAX_PLAN_DAYS, PLAN_DAYS, dayGroups, dishesToShop, hasEarlierDays, planWindow, type DayGroup } from '../view';
import { AddDishSheet } from './AddDishSheet';
import { DaySheet } from './DaySheet';
import { DishSheet } from './DishSheet';

type Entry = WithId<MealPlanEntry>;

type Open =
  | { sheet: 'day'; first: string; last: string }
  | { sheet: 'dish'; entryId: string }
  /** `replace`: the entry that gets the chosen dish instead of a new one. `from`: the sheet it is a further step of. */
  | { sheet: 'add'; date: string; replace?: string; from?: Open };

/**
 * The Plan tab: the days from today on with their dishes. One button fills the open days with
 * suggestions, everything else is said where it differs: on a day or on a dish.
 */
export function PlanScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { household, me, people } = useReadySession();
  const hid = household.id;
  const state = usePlanState(hid, people.filter((person) => !person.removedAt).length);
  const shopping = useShoppingItems(hid);
  const [open, setOpen] = useState<Open | null>(null);
  const [earlier, setEarlier] = useState(false);
  /** A week, until "Show more days". Not kept: the next time, the plan is a week again. */
  const [days, setDays] = useState(PLAN_DAYS);
  const [footerHeight, setFooterHeight] = useState(0);
  // The bar already clears a little above the tab bar. Only what the buttons need on top of that.
  useUndoBarLift(Math.max(0, footerHeight - spacing.xl));

  if (!state) return <SafeAreaView style={styles.screen} edges={['top']} />;

  /** Applies what an action changes. With a message, it can be taken back. */
  function act(changes: PlanChange[], message?: string) {
    if (changes.length === 0) return;
    const undo = applyChanges(hid, changes, me.id, shopping.data);
    if (message) offerUndo(message, undo);
  }

  // The button fills what the list shows.
  const window = planWindow(state.today, days);
  const toFill = state.dishes.length > 0 ? openDays(state, window).length : 0;
  const toShop = dishesToShop(state).length;

  function suggestDishes() {
    if (!state) return;
    const changes = fill(state, window, () => newEntryId(hid));
    const count = daysFilled(changes);
    if (count === 0) showToast(t('plan.noneFits'), true);
    else act(changes, t('plan.filled', { count }));
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('module.mealplan')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.list}>
        {state.dishes.length === 0 && <Text style={styles.hint}>{t('plan.noRecipes')}</Text>}
        {hasEarlierDays(state) && (
          <Pressable accessibilityRole="button" hitSlop={8} style={styles.earlier} onPress={() => setEarlier(!earlier)}>
            <Text style={styles.link}>{t(earlier ? 'plan.hideEarlier' : 'plan.showEarlier')}</Text>
          </Pressable>
        )}
        {dayGroups(state, earlier, days).map((group) => (
          <Day
            key={group.first}
            state={state}
            group={group}
            onOpenDay={() => setOpen({ sheet: 'day', first: group.first, last: group.last })}
            onAdd={() => setOpen({ sheet: 'add', date: group.first })}
            onOpenDish={(entry) => setOpen({ sheet: 'dish', entryId: entry.id })}
          />
        ))}
        {days < MAX_PLAN_DAYS && (
          <Pressable accessibilityRole="button" hitSlop={8} style={styles.more} onPress={() => setDays(days + PLAN_DAYS)}>
            <Text style={styles.link}>{t('plan.showMore')}</Text>
          </Pressable>
        )}
      </ScrollView>

      <PlanFooter toFill={toFill} toShop={toShop} onSuggest={suggestDishes} onHeight={setFooterHeight} />
      <PlanSheets state={state} open={open} setOpen={setOpen} newId={() => newEntryId(hid)} act={act} />
    </SafeAreaView>
  );
}

/** The buttons above the tab bar. Reports its height, also when it has none. */
function PlanFooter({
  toFill,
  toShop,
  onSuggest,
  onHeight,
}: {
  /** Open days that can be filled. */
  toFill: number;
  /** Dishes that are not on the shopping list yet. */
  toShop: number;
  onSuggest: () => void;
  onHeight: (height: number) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <View onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
      {(toFill > 0 || toShop > 0) && (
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

/** The sheet that is open, if any. */
function PlanSheets({
  state,
  open,
  setOpen,
  newId,
  act,
}: {
  state: PlanState;
  open: Open | null;
  setOpen: (open: Open | null) => void;
  newId: () => string;
  act: (changes: PlanChange[], message?: string) => void;
}) {
  const { language } = useI18n();
  const close = () => setOpen(null);
  if (open?.sheet === 'day') {
    return (
      <DaySheet
        state={state}
        first={open.first}
        last={open.last}
        newId={newId}
        act={act}
        onAdd={(date) => setOpen({ sheet: 'add', date, from: open })}
        onClose={close}
      />
    );
  }
  if (open?.sheet === 'dish') {
    const entry = state.entries.find((candidate) => candidate.id === open.entryId);
    // Gone, e.g. removed on another device: nothing is left to show.
    if (!entry) return null;
    return (
      <DishSheet
        state={state}
        entry={entry}
        language={language}
        newId={newId}
        act={act}
        onSearch={() => setOpen({ sheet: 'add', date: entry.date, replace: entry.id, from: open })}
        onClose={close}
      />
    );
  }
  if (open?.sheet === 'add') {
    const { from } = open;
    return (
      <AddDishSheet
        state={state}
        date={open.date}
        replace={state.entries.find((entry) => entry.id === open.replace)}
        newId={newId}
        act={act}
        onBack={from ? () => setOpen(from) : undefined}
        onClose={close}
      />
    );
  }
  return null;
}

function Day({
  state,
  group,
  onOpenDay,
  onAdd,
  onOpenDish,
}: {
  state: PlanState;
  group: DayGroup;
  onOpenDay: () => void;
  onAdd: () => void;
  onOpenDish: (entry: Entry) => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { first, last, day, entries, past } = group;
  const isToday = first === state.today;
  const heading = [daysText(first, last, language), ...dayMarks(day, language)].join(' · ');

  return (
    <View>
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
        <DishCard key={entry.id} state={state} entry={entry} onOpen={() => onOpenDish(entry)} />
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

function DishCard({ state, entry, onOpen }: { state: PlanState; entry: Entry; onOpen: () => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  if (entry.leftoverOf) return <LeftoversCard state={state} entry={entry} onOpen={onOpen} />;

  const dish = state.dishes.find((candidate) => candidate.id === entry.recipeId);
  const gone = entry.recipeId !== undefined && !dish;
  const name = dish?.name ?? (gone ? t('plan.recipeGone') : (entry.title ?? ''));
  const detail = dishDetail(state, entry, dish, language);
  const servings = servingsOf(state, entry);
  // A recipe opens as it is planned. Everything else has nothing to open but its sheet.
  const openRecipe = (id: string) => router.push({ pathname: '/recipe/[id]', params: { id, servings: String(servings) } });

  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" style={styles.cardMain} onPress={dish ? () => openRecipe(dish.id) : onOpen}>
        <View style={styles.cardText}>
          <Text style={[styles.name, gone && styles.muted]}>{name}</Text>
          {detail !== '' && <Text style={styles.detail}>{detail}</Text>}
        </View>
        {entry.recipeId && <Text style={styles.value}>{t('plan.servingsFor', { count: servings })}</Text>}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('plan.change', { name })}
        hitSlop={8}
        style={styles.cardAction}
        onPress={onOpen}
      >
        <Ionicons name="swap-horizontal" size={22} color={colors.primary} />
      </Pressable>
    </View>
  );
}

/** A day that eats what another day cooked. */
function LeftoversCard({ state, entry, onOpen }: { state: PlanState; entry: Entry; onOpen: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const source = state.entries.find((other) => other.id === entry.leftoverOf);
  const name = state.dishes.find((candidate) => candidate.id === source?.recipeId)?.name ?? source?.title;
  return (
    <Pressable accessibilityRole="button" style={styles.card} onPress={onOpen}>
      <Ionicons name="repeat-outline" size={22} color={colors.muted} />
      <Text style={[styles.name, styles.cardText]}>{name ? t('plan.leftovers', { name }) : t('plan.leftoversPlain')}</Text>
      <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
    </Pressable>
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: 56,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.m,
  },
  cardMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  cardText: { flex: 1 },
  cardAction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.s },
  name: { fontSize: 17, color: colors.text },
  muted: { color: colors.muted },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  value: { fontSize: 15, color: colors.muted },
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
}));
