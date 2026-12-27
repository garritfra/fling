import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import type { MealPlanEntry, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { normalizeName } from '../../../lib/catalog';
import { Card, Input, Row } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { addDish, replaceDish, withChanges, type PlanChange } from '../changes';
import { longDay, shortDay } from '../dates';
import { cookedDays, rankDishes, standingOf, type PlanState } from '../suggest';
import { formatDuration, lastCookedText } from '../texts';

/**
 * Chooses a dish for a day: the household's recipes, those that fit the day best first, or a few
 * words for what needs no recipe ("eating out").
 */
export function AddDishSheet({
  state,
  date,
  replace,
  newId,
  act,
  onBack,
  onClose,
}: {
  state: PlanState;
  date: string;
  /** The entry that gets the chosen dish, instead of a new entry. */
  replace?: WithId<MealPlanEntry>;
  newId: () => string;
  act: (changes: PlanChange[], message?: string) => void;
  /** Opened as a further step of another sheet: leads back to it. */
  onBack?: () => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const [search, setSearch] = useState('');
  const text = search.trim();
  const needle = normalizeName(text);

  const dishes = useMemo(() => {
    // As if the dish to replace was not planned, so that it does not push others away.
    const base = replace ? withChanges(state, [{ type: 'remove', entry: replace }]) : state;
    const fitting = rankDishes(base, date, { littleTime: false }).map(({ dish }) => dish);
    const others = base.dishes.filter((dish) => !fitting.includes(dish)).sort((a, b) => a.name.localeCompare(b.name));
    return [...fitting, ...others]
      .filter((dish) => dish.id !== replace?.recipeId)
      .map((dish) => ({
        dish,
        standing: standingOf(base, dish.id, date),
        // A day from today on is not "cooked" yet, whatever side of `date` it is on.
        planned: cookedDays(base, dish.id).find((day) => day >= base.today),
      }));
  }, [state, date, replace]);
  const matches = dishes.filter(({ dish }) => normalizeName(dish.name).includes(needle));
  const exact = matches.some(({ dish }) => normalizeName(dish.name) === needle);

  function choose(dish: { recipeId: string } | { title: string }) {
    onClose();
    act(replace ? replaceDish(state, replace, dish) : addDish(date, dish, newId()));
  }
  const detail = ({ dish, standing, planned }: (typeof dishes)[number]) =>
    [
      planned ? t('addDish.planned', { day: shortDay(planned, language) }) : lastCookedText(standing, language),
      dish.minutes ? formatDuration(dish.minutes) : undefined,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Sheet
      title={replace ? t('dishSheet.search') : t('day.add')}
      subtitle={longDay(date, language)}
      onBack={onBack}
      onClose={onClose}
    >
      <Input
        value={search}
        onChangeText={setSearch}
        autoFocus
        placeholder={t('addDish.placeholder')}
        accessibilityLabel={t('addDish.placeholder')}
        returnKeyType="done"
      />
      <View style={styles.list}>
        {matches.length > 0 && (
          <Card>
            {matches.map((match) => (
              <Row
                key={match.dish.id}
                title={match.dish.name}
                detail={detail(match)}
                onPress={() => choose({ recipeId: match.dish.id })}
              />
            ))}
          </Card>
        )}
        {text !== '' && !exact && (
          <Card>
            <Row title={t('addDish.free', { text })} icon="add" tone="accent" onPress={() => choose({ title: text })} />
          </Card>
        )}
        {text === '' && dishes.length === 0 && <Text style={styles.hint}>{t('addDish.empty')}</Text>}
      </View>
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  list: { gap: spacing.m, marginTop: spacing.m },
  hint: { color: colors.muted },
}));
