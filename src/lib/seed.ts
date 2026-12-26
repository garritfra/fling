import { de } from '../i18n/de';

/**
 * Starter content of a household: a set of labels and a supermarket list in the usual walking
 * order. Everything can be changed afterwards. Names are written in the language active at creation.
 * The ids are fixed, so two devices starting at the same time write the same documents instead of
 * duplicates. They are part of the stored data and must not be renamed.
 */
export const seedLabels = [
  { id: 'obst-gemuese', nameKey: 'seed.obst-gemuese' },
  { id: 'brot-backwaren', nameKey: 'seed.brot-backwaren' },
  { id: 'kuehlregal', nameKey: 'seed.kuehlregal' },
  { id: 'fleisch-fisch', nameKey: 'seed.fleisch-fisch' },
  { id: 'tiefkuehl', nameKey: 'seed.tiefkuehl' },
  // Not "pantry": that is the name of the switch for things you always have at home.
  { id: 'trockenwaren', nameKey: 'seed.trockenwaren' },
  { id: 'gewuerze-backen', nameKey: 'seed.gewuerze-backen' },
  { id: 'suesses-snacks', nameKey: 'seed.suesses-snacks' },
  { id: 'getraenke', nameKey: 'seed.getraenke' },
  { id: 'drogerie', nameKey: 'seed.drogerie' },
  { id: 'haushalt', nameKey: 'seed.haushalt' },
  // For what fits nowhere else, so that sorting items into labels comes to an end.
  { id: 'sonstiges', nameKey: 'seed.sonstiges' },
] as const;

export const seedList = {
  id: 'supermarkt',
  nameKey: 'seed.supermarkt',
  labelIds: seedLabels.map((label) => label.id) as string[],
} as const;

/** Before labels existed, every item had exactly one of these categories, stored as German text. */
const legacyCategories: Record<string, string> = {
  ...Object.fromEntries(seedLabels.map((label) => [de[label.nameKey], label.id])),
  Vorrat: 'trockenwaren',
};

/** Label for a former category. Unknown ones become "no label". */
export function legacyCategoryLabelIds(category: unknown): string[] {
  const labelId = typeof category === 'string' ? legacyCategories[category] : undefined;
  return labelId ? [labelId] : [];
}
