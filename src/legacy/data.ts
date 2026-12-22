import { z } from 'zod';
import type { WithId } from '../../schema';

/**
 * Datenmodell der bisherigen Flutter-App (0.11.x), soweit die Übernahme es liest:
 *
 *   users/{uid}                                  Haushalte des Nutzers
 *   households/{id}                              { name }, Mitglieder unter members/{uid}
 *   households/{id}/lists/{id}/items/{id}        { text, checked, tags? }
 *   households/{id}/templates/{id}/items/{id}    { text, tags? }
 *
 * Der Ordner `src/legacy/` kann weg, sobald niemand die alte App mehr benutzt.
 */

const strings = z.array(z.string()).nullish();

/** Die Haushalte stehen je nach Alter des Dokuments in verschiedenen Feldern. */
const LegacyUser = z.object({
  households: strings,
  household_ids: strings,
  current_household: z.string().nullish(),
  current_household_id: z.string().nullish(),
});

/** Alle Haushalte aus dem Nutzerdokument, der zuletzt gewählte zuerst. */
export function legacyHouseholdIds(user: unknown): string[] {
  const parsed = LegacyUser.safeParse(user);
  if (!parsed.success) return [];
  const { current_household, current_household_id, households, household_ids } = parsed.data;
  const ids = [current_household, current_household_id, ...(households ?? []), ...(household_ids ?? [])];
  return [...new Set(ids.filter((id): id is string => !!id))];
}

export const LegacyHouseholdDoc = z.object({
  name: z.string().catch(''),
  /** Neue Haushalte, in die dieser schon übernommen wurde. Schreibt nur die neue App. */
  importedInto: z.array(z.string()).catch([]),
});

export const LegacyItemDoc = z.object({
  text: z.string().refine((text) => text.trim() !== ''),
  checked: z.boolean().catch(false),
  tags: z.array(z.string()).catch([]),
});
export type LegacyItem = z.infer<typeof LegacyItemDoc>;

/** Eine alte Liste oder Vorlage mit ihren Einträgen. */
export interface LegacyCollection {
  id: string;
  name: string;
  items: WithId<LegacyItem>[];
}

export interface LegacyHousehold {
  id: string;
  name: string;
  /** Schon in einen anderen neuen Haushalt übernommen, z. B. von einem anderen Mitglied. */
  importedElsewhere: boolean;
  lists: LegacyCollection[];
  templates: LegacyCollection[];
}

const count = (n: number, one: string, many: string) => (n === 0 ? undefined : n === 1 ? `1 ${one}` : `${n} ${many}`);

/** "3 Listen, 1 Vorlage" */
export function describeLegacyHousehold(household: LegacyHousehold): string {
  return [
    count(household.lists.length, 'Liste', 'Listen'),
    count(household.templates.length, 'Vorlage', 'Vorlagen'),
  ]
    .filter(Boolean)
    .join(', ');
}
