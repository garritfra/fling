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
  const { status } = useSession();
  const { list, viewer, member, loaded, sharedCount } = useList(id);
  const [choosing, setChoosing] = useState(false);
  const { opened, switched } = useOpenedHousehold(member);
  useOtherHousehold(id, !list && loaded && !opened);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (list || !loaded) return;
    const timer = setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [list, loaded]);

  if (list && viewer) {
    // Guests without an account only have other lists if someone else shares one with them.
    const single = status === 'guest' && sharedCount < 2;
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

/** The list, if it is one of the active household (`member`) or shared with the user, and who the user is on it. */
function useList(id: string) {
  const { status, user, me, people, household } = useSession();
  const own = useChecklists(household?.id);
  const shared = useSharedLists(user?.uid);

  const ownList = own.data.find((list) => list.id === id);
  const sharedList = ownList ? undefined : shared.data.find((list) => list.id === id);

  const viewer = useMemo((): Viewer | undefined => {
    if (!user) return undefined;
    if (ownList && household && me) {
      const names = namesOf(ownList.share, people);
      return { uid: user.uid, householdId: household.id, personId: me.id, member: true, account: true, names };
    }
    const guest = sharedList?.share.guests[user.uid];
    if (!sharedList || !guest) return undefined;
    const { share } = sharedList;
    const names = namesOf(share);
    return { uid: user.uid, householdId: share.householdId, personId: guest.id, member: false, account: status !== 'guest', names };
  }, [status, user, me, people, household, ownList, sharedList]);

  return {
    list: ownList ?? sharedList,
    viewer,
    member: !!ownList,
    loaded: (!household || own.loaded) && shared.loaded,
    sharedCount: shared.data.length,
  };
}

/** The household the list was opened in. After switching to another one, its shopping list is what counts. */
function useOpenedHousehold(member: boolean): { opened: boolean; switched: boolean } {
  const navigation = useNavigation();
  const householdId = useSession().household?.id;
  const [openedIn, setOpenedIn] = useState<string>();
  if (member && openedIn === undefined) setOpenedIn(householdId);
  const opened = openedIn !== undefined;
  const switched = opened && openedIn !== householdId;
  useEffect(() => {
    if (switched) navigation.dispatch(StackActions.popToTop());
  }, [switched, navigation]);
  return { opened, switched };
}

/** Switches to another household of the user if the list belongs to it. `missing`: it is not in the active one. */
function useOtherHousehold(id: string, missing: boolean): void {
  const { household, households, setActiveHousehold } = useSession();
  const others = households.filter((h) => h.id !== household?.id).map((h) => h.id).join();
  const search = missing ? others : '';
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
}
