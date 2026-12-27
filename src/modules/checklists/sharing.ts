import type { Checklist, Household, ListGuest, ListShare, Person, WithId } from '../../../schema';

/** Lists shared with people outside of the household: who uses them and who is who in the entries. */

export type SharedList = WithId<Checklist> & { share: ListShare };

/** Someone who came with the link, on all of their devices. */
export interface Guest {
  id: string;
  name: string;
  /** Without one, they only gave a name. */
  account: boolean;
  uids: string[];
}

/** Whether anyone outside of the household can use the list, or could join. */
export function isShared(list: Checklist): list is Checklist & { share: ListShare } {
  return !!list.share && (list.share.link !== undefined || list.share.guestUids.length > 0);
}

/** The guests who currently have access, in the order in which they joined. */
export function guestsOf({ guests, guestUids }: Pick<ListShare, 'guests' | 'guestUids'>): Guest[] {
  const byId = new Map<string, Guest>();
  for (const uid of guestUids) {
    const guest: ListGuest | undefined = guests[uid];
    if (!guest) continue;
    const known = byId.get(guest.id);
    byId.set(guest.id, {
      id: guest.id,
      name: guest.name,
      account: guest.account || !!known?.account,
      uids: [...(known?.uids ?? []), uid],
    });
  }
  return [...byId.values()];
}

/** Whom someone can say they are when they come back on another device. */
export function returningGuests(share: Pick<ListShare, 'guests' | 'guestUids'>): { id: string; name: string }[] {
  return guestsOf(share)
    .filter((guest) => !guest.account)
    .map(({ id, name }) => ({ id, name }));
}

/** Everyone who can be named in the entries, by the id that is stored there. Also those who no longer have access. */
export function namesOf(share: ListShare | undefined, people: WithId<Person>[] = []): Map<string, string> {
  return new Map([
    ...Object.values(share?.guests ?? {}).map(({ id, name }): [string, string] => [id, name]),
    ...Object.entries(share?.members ?? {}),
    ...people.map((person): [string, string] => [person.id, person.displayName]),
  ]);
}

/** What guests see of the household: the names of those who can open the list. */
export function memberNames({ memberUids }: Pick<Household, 'memberUids'>, people: WithId<Person>[]): Record<string, string> {
  const members = people.filter((person) => person.uid && memberUids.includes(person.uid));
  return Object.fromEntries(members.map((person) => [person.id, person.displayName]));
}

export function sameNames(a: Record<string, string>, b: Record<string, string>): boolean {
  const ids = Object.keys(a);
  return ids.length === Object.keys(b).length && ids.every((id) => a[id] === b[id]);
}

/** "Garrit, Lia and Mia". `and` is translated and includes its spaces. */
export function enumerate(names: string[], and: string): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`;
}

/** At the end of a row, where the entry itself matters more. Never wraps. */
export function shortName(name: string): string {
  const short = name.length > 16 ? `${name.slice(0, 15).trimEnd()}…` : name;
  return short.replace(/ /g, '\u00a0').replace(/-/g, '\u2011');
}
