import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useIngredients } from '../../catalog/api';
import { useI18n } from '../../i18n';
import { serverErrorText } from '../../lib/serverErrors';
import { useRecipes } from '../../modules/recipes/api';
import { useShoppingItems } from '../../modules/shopping/api';
import { Alert } from '../../ui/messages';
import { JoinError, joinHousehold, leaveHousehold } from '../household';
import { useReadySession } from '../session';

const SETTLE_MS = 5_000;

/** Joins a household with a code or the token of a link. */
export function useJoin() {
  const { t } = useI18n();
  const { user, households, household, setActiveHousehold, people } = useReadySession();
  const [joining, setJoining] = useState(false);

  // The household created automatically on first sign-in is silently discarded on joining if it is
  // still empty. Users with several households created them on purpose.
  const items = useShoppingItems(household.id);
  const ingredients = useIngredients(household.id, true);
  const recipes = useRecipes(household.id, true);
  const contents = [items, ingredients, recipes];
  /** Whether it is empty is only known once the server has confirmed it. */
  const settled = households.length > 1 || contents.every((q) => q.loaded && !q.fromCache);
  const discardCurrent =
    households.length === 1 &&
    settled &&
    contents.every((q) => q.data.length === 0) &&
    people.length === 1 &&
    household.memberUids.length === 1;

  const latest = useRef({ settled, discardCurrent, household });
  useEffect(() => {
    latest.current = { settled, discardCurrent, household };
  });

  async function join(id: string) {
    setJoining(true);
    try {
      // Whoever follows an invitation taps "Join" seconds after the household was created.
      const deadline = Date.now() + SETTLE_MS;
      while (!latest.current.settled && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
      const previous = latest.current;
      const joinedId = await joinHousehold(id, user.uid, households);
      setActiveHousehold(joinedId);
      if (previous.discardCurrent) leaveHousehold(previous.household, user.uid);
      // To the tabs. If the user is new to the household, the route guards in the root layout first show "who am I".
      router.dismissTo('/');
    } catch (error) {
      Alert.alert(t('join.failed'), error instanceof JoinError ? error.message : serverErrorText(error));
    } finally {
      setJoining(false);
    }
  }

  return { join, joining, discardCurrent };
}
