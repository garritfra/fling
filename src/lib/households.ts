import type { Household, Invite, Person, WithId } from '../../schema';
import { isLinkToken } from './links';

/** All households that are not deleted, oldest first. */
export function openHouseholds(households: WithId<Household>[]): WithId<Household>[] {
  return households
    .filter((h) => !h.deletedAt)
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.id.localeCompare(b.id));
}

/** The first preferred household that (still) exists, otherwise the oldest. */
export function pickHousehold(
  open: WithId<Household>[],
  preferredIds: (string | null | undefined)[],
): WithId<Household> | undefined {
  for (const id of preferredIds) {
    const household = open.find((h) => h.id === id);
    if (household) return household;
  }
  return open[0];
}

/**
 * The admins, longest-standing member first. Entries of people who have left do not count. Without
 * any admin left (or in households from before admins existed) it is the longest-standing member.
 * Same logic in `firestore.rules`.
 */
export function adminsOf({ memberUids, adminUids = [] }: Pick<Household, 'memberUids' | 'adminUids'>): string[] {
  const admins = memberUids.filter((uid) => adminUids.includes(uid));
  return admins.length > 0 ? admins : memberUids.slice(0, 1);
}

/** Who becomes admin when `uid` leaves; `undefined` if an admin remains or nobody is left. */
export function nextAdmin(household: Pick<Household, 'memberUids' | 'adminUids'>, uid: string): string | undefined {
  const memberUids = household.memberUids.filter((member) => member !== uid);
  const [first] = adminsOf({ ...household, memberUids });
  return adminsOf(household).includes(first) ? undefined : first;
}

export interface Resident {
  /** Stable key for lists and selection. */
  key: string;
  role: 'admin' | 'member' | 'guest';
  /** Missing for guests. */
  uid?: string;
  /** Missing as long as a new member has not said who they are. They already have access. */
  person?: WithId<Person>;
}

/**
 * Everyone who currently belongs to the household: the user first, then admins, members and guests,
 * each by name. People who left are still in `people`, but not listed.
 */
export function residentsOf(
  household: Pick<Household, 'memberUids' | 'adminUids'>,
  people: WithId<Person>[],
  ownUid: string,
): Resident[] {
  const admins = adminsOf(household);
  const members = household.memberUids.map(
    (uid): Resident => ({
      key: uid,
      uid,
      role: admins.includes(uid) ? 'admin' : 'member',
      person: people.find((p) => p.uid === uid),
    }),
  );
  const guests = people
    .filter((p) => !p.uid && !p.removedAt)
    .map((person): Resident => ({ key: person.id, role: 'guest', person }));
  const roles = ['admin', 'member', 'guest'];
  return [...members, ...guests].sort(
    (a, b) =>
      Number(b.uid === ownUid) - Number(a.uid === ownUid) ||
      roles.indexOf(a.role) - roles.indexOf(b.role) ||
      (a.person?.displayName ?? '').localeCompare(b.person?.displayName ?? ''),
  );
}

/**
 * The invitations into a household that can still be used, the one that expires last first. The short code of
 * a link is left out, it belongs to the same invitation. `invites` are the user's own, for all their households.
 */
export function openInvites(invites: WithId<Invite>[], householdId: string, now: number): WithId<Invite>[] {
  return invites
    .filter((invite) => invite.householdId === householdId && !invite.usedAt && invite.expiresAt.toMillis() > now)
    .filter((invite) => isLinkToken(invite.id))
    .sort((a, b) => b.expiresAt.toMillis() - a.expiresAt.toMillis() || a.id.localeCompare(b.id));
}
