import { z } from 'zod';
import type { WithId } from '../../schema';
import { t } from '../i18n/core';

/**
 * Data model of the previous Flutter app (0.11.x), as far as the import reads it:
 *
 *   users/{uid}                                  households of the user
 *   households/{id}                              { name }, members under members/{uid}
 *   households/{id}/lists/{id}/items/{id}        { text, checked, tags? }
 *   households/{id}/templates/{id}/items/{id}    { text, tags? }
 *
 * The folder `src/legacy/` can go once nobody uses the old app anymore.
 */

const strings = z.array(z.string()).nullish();

/** Depending on the age of the document, the households are in different fields. */
const LegacyUser = z.object({
  households: strings,
  household_ids: strings,
  current_household: z.string().nullish(),
  current_household_id: z.string().nullish(),
});

/** All households from the user document, the last selected one first. */
export function legacyHouseholdIds(user: unknown): string[] {
  const parsed = LegacyUser.safeParse(user);
  if (!parsed.success) return [];
  const { current_household, current_household_id, households, household_ids } = parsed.data;
  const ids = [current_household, current_household_id, ...(households ?? []), ...(household_ids ?? [])];
  return [...new Set(ids.filter((id): id is string => !!id))];
}

export const LegacyHouseholdDoc = z.object({
  name: z.string().catch(''),
  /** New households this one was already imported into. Only written by the new app. */
  importedInto: z.array(z.string()).catch([]),
});

export const LegacyItemDoc = z.object({
  text: z.string().refine((text) => text.trim() !== ''),
  checked: z.boolean().catch(false),
  tags: z.array(z.string()).catch([]),
});
export type LegacyItem = z.infer<typeof LegacyItemDoc>;

/** An old list or template with its entries. */
export interface LegacyCollection {
  id: string;
  name: string;
  items: WithId<LegacyItem>[];
}

export interface LegacyHousehold {
  id: string;
  name: string;
  /** Other new households it has already been imported into, including by other members. */
  importedInto: string[];
  lists: LegacyCollection[];
  templates: LegacyCollection[];
}

/**
 * Hint if the old household has already been imported elsewhere. `own` are the user's new households:
 * only for one they are not in can they still ask for an invitation.
 */
export function importedElsewhereHint(household: LegacyHousehold, own: { id: string; name: string }[]): string | undefined {
  if (household.importedInto.length === 0) return undefined;
  const names = own.filter((h) => household.importedInto.includes(h.id)).map((h) => t('legacy.quoted', { name: h.name }));
  if (names.length > 0) return t('legacy.inOwn', { names: names.join(t('common.and')) });
  return t('legacy.elsewhere');
}

/** "3 lists, 1 template" */
export function describeLegacyHousehold(household: LegacyHousehold): string {
  const { lists, templates } = household;
  return [
    lists.length > 0 && t('legacy.lists', { count: lists.length }),
    templates.length > 0 && t('legacy.templates', { count: templates.length }),
  ]
    .filter(Boolean)
    .join(', ');
}
