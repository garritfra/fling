import { router } from 'expo-router';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import { serverErrorText } from '../../lib/serverErrors';
import { Alert } from '../../ui/messages';
import { JoinError, isEmptyHousehold, joinHousehold, leaveHousehold } from '../household';
import { useReadySession } from '../session';
import { useLoaded } from '../useLoaded';

/** Joins a household with a code or the token of a link. */
export function useJoin() {
  const { t } = useI18n();
  const { user, households, household, setActiveHousehold, people } = useReadySession();
  const [joining, setJoining] = useState(false);

  // The household created automatically on first sign-in is silently discarded on joining if it is
  // still empty. Users with several households created them on purpose.
  const onlyOwn = households.length === 1 && people.length === 1 && household.memberUids.length === 1;
  const { loaded: isEmpty } = useLoaded(isEmptyHousehold, household.id);

  async function join(id: string) {
    setJoining(true);
    try {
      // Checked again: something may have been added since, also on another device.
      const discardCurrent = onlyOwn && (await isEmptyHousehold(household.id));
      const joinedId = await joinHousehold(id, user.uid, households);
      setActiveHousehold(joinedId);
      if (discardCurrent) leaveHousehold(household, user.uid);
      // To the tabs. If the user is new to the household, the route guards in the root layout first show "who am I".
      router.dismissTo('/');
    } catch (error) {
      Alert.alert(t('join.failed'), error instanceof JoinError ? error.message : serverErrorText(error));
    } finally {
      setJoining(false);
    }
  }

  return { join, joining, discardCurrent: onlyOwn && isEmpty === true };
}
