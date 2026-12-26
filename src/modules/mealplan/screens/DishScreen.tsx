import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MealPlanRecipe } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Card, Centered, Chip, Row, Section, SwitchRow } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { applyChanges, usePlanState } from '../api';
import { longDay, monthShort } from '../dates';
import { otherMonths, QUICK_MINUTES } from '../rotation';
import { cookedDays, isQuick, standingOf } from '../suggest';
import { formatDuration, monthsText, rhythmText } from '../texts';

/** The rhythms to choose from, in days. Everything in between is learned from cooking. */
const RHYTHMS = [7, 14, 28, 91, 182];
/** How many past days of cooking are listed. */
const COOKED_SHOWN = 5;

/**
 * What the plan knows about one dish: how often it comes back, when it is in season, whether it
 * keeps. Most of it is learned from cooking. Here it can be looked at and set right.
 */
export function DishScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, me, people } = useReadySession();
  const state = usePlanState(household.id, people.filter((person) => !person.removedAt).length);
  const [choosingRhythm, setChoosingRhythm] = useState(false);

  if (!state) return null;
  const dish = state.dishes.find((candidate) => candidate.id === id);
  if (!dish) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('plan.recipeGone')}</Text>
      </Centered>
    );
  }

  const facts = state.facts.get(dish.id);
  const { rhythm, season } = standingOf(state, dish.id, state.today);
  const cooked = cookedDays(state, dish.id);
  const past = cooked.filter((day) => day < state.today).reverse();
  const planned = cooked.filter((day) => day >= state.today);
  const resting = season?.restMonths ?? [];
  const inSeason = otherMonths(resting);

  /** `undefined` takes back what was set, so that the plan learns it again. */
  function set(patch: { [K in keyof MealPlanRecipe]?: MealPlanRecipe[K] | undefined }) {
    const after = Object.fromEntries(Object.entries({ ...facts, ...patch }).filter(([, value]) => value !== undefined && value !== false));
    applyChanges(household.id, [{ type: 'facts', recipeId: dish!.id, before: facts, after }], me.id, []);
  }

  function toggleMonth(month: number) {
    const next = resting.includes(month) ? resting.filter((other) => other !== month) : [...resting, month];
    // A dish without any month would never be suggested. That is what the first switch is for.
    if (next.length === 12) return;
    set({ restMonths: next.sort((a, b) => a - b) });
  }

  const rhythmSource =
    rhythm.source === 'learned' ? t('dish.rhythmLearned') : rhythm.source === 'set' ? t('dish.rhythmSet') : t('dish.rhythmDefault');
  const seasonText =
    resting.length === 0
      ? t('dish.allYear')
      : t(season?.source === 'learned' ? 'dish.seasonLearned' : 'dish.seasonSet', { months: monthsText(inSeason, language) });

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.name}>{dish.name}</Text>
        <Section title={t('dish.suggestions')}>
          <Card>
            <SwitchRow
              title={t('dish.suggest')}
              detail={t('dish.suggestText')}
              value={!facts?.never}
              onChange={(value) => set({ never: value ? undefined : true })}
            />
            <Row
              title={t('dish.rhythm')}
              detail={rhythmSource}
              value={rhythmText(rhythm.days, language)}
              chevron
              onPress={() => setChoosingRhythm(true)}
            />
            <SwitchRow
              title={t('dish.keeps')}
              detail={t('dish.keepsText')}
              value={facts?.keeps === true}
              onChange={(value) => set({ keeps: value ? true : undefined })}
            />
            <Row
              title={t('dish.quick')}
              detail={t('dish.quickText', { minutes: QUICK_MINUTES })}
              value={
                dish.minutes === undefined
                  ? t('dish.quickUnknown')
                  : `${t(isQuick(dish) ? 'dish.quickYes' : 'dish.quickNo')} · ${formatDuration(dish.minutes)}`
              }
            />
          </Card>
        </Section>

        <Section title={t('dish.season')}>
          <Text style={styles.text}>{seasonText}</Text>
          <View style={styles.months}>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
              <Chip
                key={month}
                label={monthShort(month, language)}
                selected={!resting.includes(month)}
                onPress={() => toggleMonth(month)}
              />
            ))}
          </View>
          {facts?.restMonths && (
            <Card>
              <Row title={t('dish.seasonAuto')} detail={t('dish.seasonAutoText')} icon="refresh" onPress={() => set({ restMonths: undefined })} />
            </Card>
          )}
        </Section>

        {(past.length > 0 || planned.length > 0) && (
          <Section title={t('dish.cooked')}>
            <Card>
              {planned.map((day) => (
                <Row key={day} title={longDay(day, language)} value={t('dish.planned')} />
              ))}
              {past.slice(0, COOKED_SHOWN).map((day) => (
                <Row key={day} title={longDay(day, language)} value={day.slice(0, 4)} />
              ))}
            </Card>
            {past.length > COOKED_SHOWN && (
              <Text style={styles.muted}>{t('dish.cookedMore', { count: past.length - COOKED_SHOWN })}</Text>
            )}
          </Section>
        )}
      </ScrollView>

      {choosingRhythm && (
        <Sheet title={t('dish.rhythm')} onClose={() => setChoosingRhythm(false)}>
          <Card>
            {[undefined, ...RHYTHMS].map((days) => {
              const chosen = facts?.everyDays === days;
              return (
                <Row
                  key={days ?? 'auto'}
                  title={days ? rhythmText(days, language) : t('dish.rhythmAuto')}
                  detail={days ? undefined : t('dish.rhythmAutoText')}
                  accessibilityRole="radio"
                  checked={chosen}
                  trailing={chosen ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
                  onPress={() => {
                    set({ everyDays: days });
                    setChoosingRhythm(false);
                  }}
                />
              );
            })}
          </Card>
        </Sheet>
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: spacing.xl },
  name: { fontSize: 24, fontWeight: '700', color: colors.text, marginBottom: spacing.l },
  text: { fontSize: 15, color: colors.text },
  muted: { color: colors.muted },
  months: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
}));
