import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import type { MealPlanEntry, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { isSuggestion, servingsOf, type PlanState } from '../suggest';
import { dishDetail, entryName } from '../texts';
import { HOLD_MS, type PlanDrag } from './drag';

type Entry = WithId<MealPlanEntry>;

/**
 * A dish in the plan. A suggestion is dashed and tinted until someone keeps it, and has a button that
 * puts the next one in its place. Tapping opens the recipe, the dots and holding open what can be changed.
 * Holding also lifts it, to drag it to another day: leftovers go where their dish goes, and what is
 * past stays.
 */
export function DishCard({
  state,
  entry,
  drag,
  lifted,
  onOpen,
  onSwap,
}: {
  state: PlanState;
  entry: Entry;
  drag: PlanDrag;
  /** It is being dragged. */
  lifted: boolean;
  onOpen: () => void;
  /** Puts the next suggestion in its place. */
  onSwap: () => void;
}) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const draggable = !entry.leftoverOf && entry.date >= state.today;
  const entryId = entry.id;
  // Kept as long as nothing in it changes: the gesture is set up again whenever it does.
  const gesture = useMemo(
    () => ({
      enabled: draggable,
      activateAfterLongPress: HOLD_MS,
      runOnJS: true,
      // In the browser, swiping over a dish still scrolls the list. The detector takes the same setting
      // below, but the library (3.3.0) forgets it there whenever the gesture is set up.
      touchAction: 'pan-y' as const,
      onActivate: () => drag.lift(entryId),
      onUpdate: (event: { translationY: number; absoluteY: number }) => drag.move(event.translationY, event.absoluteY),
      onFinalize: () => drag.drop(entryId),
    }),
    [drag, entryId, draggable],
  );
  const pan = usePanGesture(gesture);
  if (entry.leftoverOf) return <LeftoversCard state={state} entry={entry} onOpen={onOpen} />;

  const dish = state.dishes.find((candidate) => candidate.id === entry.recipeId);
  const gone = entry.recipeId !== undefined && !dish;
  const name = entryName(state, entry, language);
  const detail = dishDetail(state, entry, dish, language);
  const open = isSuggestion(entry) && entry.date >= state.today;
  // A recipe opens as it is planned. Everything else has nothing to open but its sheet.
  const openRecipe = (id: string) =>
    router.push({
      pathname: '/recipe/[id]',
      params: { id, servings: String(servingsOf(state, entry)) },
    });

  // The tap that ends a hold is not a tap.
  const tap = (action: () => void) => () => {
    if (!drag.held()) action();
  };

  return (
    // Swiping over a dish still scrolls the list, and holding one does not select its text.
    <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
      <Animated.View
        style={[
          styles.card,
          open && styles.suggestion,
          lifted && styles.lifted,
          lifted && { transform: [{ translateY: drag.offset }] },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          style={styles.cardMain}
          onPress={tap(dish ? () => openRecipe(dish.id) : onOpen)}
          onLongPress={draggable ? undefined : onOpen}
        >
          <View style={styles.cardText}>
            <Text style={[styles.name, gone && styles.muted]}>{name}</Text>
            {detail !== '' && <Text style={styles.detail}>{detail}</Text>}
          </View>
        </Pressable>
        {open && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('plan.swap', { name })}
            hitSlop={4}
            style={styles.cardAction}
            onPress={tap(onSwap)}
          >
            <Ionicons name="shuffle" size={22} color={colors.primary} />
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('plan.change', { name })}
          hitSlop={4}
          style={styles.cardAction}
          onPress={tap(onOpen)}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.primary} />
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

/** A day that eats what another day cooked. */
function LeftoversCard({ state, entry, onOpen }: { state: PlanState; entry: Entry; onOpen: () => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const source = state.entries.find((other) => other.id === entry.leftoverOf);
  const open = isSuggestion(entry) && !source?.shoppedAt && entry.date >= state.today;
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.card, styles.leftovers, open && styles.suggestion]}
      onPress={onOpen}
    >
      <Ionicons name="repeat-outline" size={22} color={colors.muted} />
      <Text style={[styles.name, styles.cardText]}>
        {source ? t('plan.leftovers', { name: entryName(state, entry, language) }) : t('plan.leftoversPlain')}
      </Text>
      <Ionicons name="ellipsis-horizontal" size={20} color={colors.primary} />
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    backgroundColor: colors.surface,
    borderRadius: 10,
    // Also without a suggestion, so that keeping one does not move the list.
    borderWidth: 1.5,
    borderColor: colors.surface,
    marginBottom: spacing.xs,
    paddingLeft: spacing.m,
    paddingRight: spacing.xs,
  },
  suggestion: {
    backgroundColor: colors.tint,
    borderColor: colors.primary,
    borderStyle: 'dashed',
  },
  lifted: {
    zIndex: 1,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  leftovers: { gap: spacing.m, paddingRight: spacing.m + spacing.xs },
  cardMain: { flex: 1, paddingVertical: spacing.m },
  cardText: { flex: 1 },
  cardAction: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 17, color: colors.text },
  muted: { color: colors.muted },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
}));
