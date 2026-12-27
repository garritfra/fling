export type Language = 'en' | 'de';

export interface AddedItem {
  ingredientId: string;
  /** personId */
  createdBy: string;
}

export interface Person {
  displayName: string;
  uid?: string;
}

/** From this many names on, the last ones are only counted. */
const MAX_NAMES = 4;
/** Entries can be long, and a notification has little space. */
const MAX_TEXT_LENGTH = 80;

const texts = {
  en: {
    and: ' and ',
    more: (count: number) => `${count} more`,
    someone: 'Someone',
    added: (who: string, _several: boolean, what: string) => `${who} added ${what}`,
    due: (what: string) => `Due today: ${what}`,
  },
  de: {
    and: ' und ',
    more: (count: number) => `${count} weitere`,
    someone: 'Jemand',
    added: (who: string, several: boolean, what: string) => `${who} ${several ? 'haben' : 'hat'} ${what} hinzugefügt`,
    due: (what: string) => `Heute fällig: ${what}`,
  },
};

function join(parts: string[], and: string): string {
  return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + and + parts.at(-1);
}

function shorten(names: string[], text: (typeof texts)[Language]): string[] {
  return names.length <= MAX_NAMES
    ? names
    : [...names.slice(0, MAX_NAMES - 1), text.more(names.length - MAX_NAMES + 1)];
}

/** What is due on a list, e.g. "Due today: Return the parcel and Call the landlord". */
export function dueMessage(entries: string[], language: Language): string {
  const text = texts[language];
  const short = entries.map((entry) => {
    const characters = [...entry];
    return characters.length > MAX_TEXT_LENGTH ? `${characters.slice(0, MAX_TEXT_LENGTH - 1).join('').trimEnd()}…` : entry;
  });
  return text.due(join(shorten(short, text), text.and));
}

/**
 * What to tell a member about the added items, e.g. "Lia added Milk and Eggs". Their own additions
 * are left out; `undefined` if nothing remains.
 */
export function addedMessage(
  uid: string,
  items: AddedItem[],
  people: Map<string, Person>,
  itemNames: Map<string, string>,
  language: Language,
): string | undefined {
  const text = texts[language];
  const others = items.filter((item) => people.get(item.createdBy)?.uid !== uid && itemNames.has(item.ingredientId));
  const names = [...new Set(others.map((item) => itemNames.get(item.ingredientId)!))];
  if (names.length === 0) return undefined;
  const who = [...new Set(others.map((item) => people.get(item.createdBy)?.displayName ?? text.someone))];
  return text.added(join(who, text.and), who.length > 1, join(shorten(names, text), text.and));
}
