import { useLocalSearchParams, useNavigation } from 'expo-router';
import { StackActions } from 'expo-router/react-navigation';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { rememberLink } from '../../../core/pendingLink';
import { useSession } from '../../../core/session';
import { Centered } from '../../../ui/components';
import { useColors } from '../../../ui/theme';
import { findHousehold, useChecklists } from '../api';
import { useSharedLists } from '../shareApi';
import { namesOf } from '../sharing';
import { ChecklistScreen, type Viewer } from './ChecklistScreen';
import { ListsSheet } from './ListsSheet';
import { NoAccess } from './NoAccess';

/** Before saying that a list is not there. One that was joined just now arrives a moment later. */
const PATIENCE_MS = 1_500;

/**
 * The address of a list, `/lists/{id}`. It opens for everyone who can use the list: its household, whichever one is
 * active, and its guests. It never lets anyone in.
 */
export function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Another list starts from scratch, also when only the address changes.
  return <OpenedList key={id} id={id} />;
}

function OpenedList({ id }: { id: string }) {
  const colors = useColors();
  const navigation = useNavigation();
  const { status, user, me, people, household, households, setActiveHousehold } = useSession();
  const own = useChecklists(household?.id);
  const shared = useSharedLists(user?.uid);
  const [choosing, setChoosing] = useState(false);

  const ownList = own.data.find((list) => list.id === id);
  const sharedList = ownList ? undefined : shared.data.find((list) => list.id === id);
  const list = ownList ?? sharedList;
  const guest = user ? sharedList?.share.guests[user.uid] : undefined;

  // The household the list was opened in. After switching to another one, its shopping list is what counts.
  const [openedIn, setOpenedIn] = useState<string>();
  if (ownList && openedIn === undefined) setOpenedIn(household?.id);
  const switched = openedIn !== undefined && openedIn !== household?.id;
  useEffect(() => {
    if (switched) navigation.dispatch(StackActions.popToTop());
  }, [switched, navigation]);

  // Perhaps it belongs to another household of the user. `undefined` while that is not known.
  const loaded = (!household || own.loaded) && shared.loaded;
  const others = households.filter((h) => h.id !== household?.id).map((h) => h.id).join();
  const search = !list && loaded && openedIn === undefined ? others : undefined;
  useEffect(() => {
    if (!search) return;
    let active = true;
    void findHousehold(search.split(','), id).then((found) => {
      if (!active || !found) return;
      setActiveHousehold(found);
      // Until its people are loaded, the app starts over and would forget the address.
      rememberLink({ type: 'list', id });
    });
    return () => {
      active = false;
    };
  }, [search, id, setActiveHousehold]);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (list || !loaded) return;
    const timer = setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [list, loaded]);

  const viewer = useMemo((): Viewer | undefined => {
    if (!user) return undefined;
    if (ownList && household && me) {
      const names = namesOf(ownList.share, people);
      return { uid: user.uid, householdId: household.id, personId: me.id, member: true, account: true, names };
    }
    if (!sharedList || !guest) return undefined;
    const { share } = sharedList;
    const names = namesOf(share);
    return { uid: user.uid, householdId: share.householdId, personId: guest.id, member: false, account: status !== 'guest', names };
  }, [status, user, me, people, household, ownList, sharedList, guest]);

  if (list && viewer) {
    // Guests without an account only have other lists if someone else shares one with them.
    const single = status === 'guest' && shared.data.length < 2;
    return (
      <>
        <ChecklistScreen checklist={list} viewer={viewer} onSwitchList={single ? undefined : () => setChoosing(true)} />
        {choosing && <ListsSheet currentId={list.id} onClose={() => setChoosing(false)} />}
      </>
    );
  }
  if (waited && !switched) return <NoAccess />;
  return (
    <Centered>
      <ActivityIndicator color={colors.primary} />
    </Centered>
  );
}
