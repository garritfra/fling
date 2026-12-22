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
  /** Andere neue Haushalte, in die er schon übernommen wurde, auch von anderen Mitgliedern. */
  importedInto: string[];
  lists: LegacyCollection[];
  templates: LegacyCollection[];
}

/**
 * Hinweis, wenn der alte Haushalt schon anderswo übernommen wurde. `own` sind die neuen Haushalte des
 * Nutzers: Nur in einen fremden kann er sich noch einladen lassen.
 */
export function importedElsewhereHint(household: LegacyHousehold, own: { id: string; name: string }[]): string | undefined {
  if (household.importedInto.length === 0) return undefined;
  const names = own.filter((h) => household.importedInto.includes(h.id)).map((h) => `„${h.name}“`);
  if (names.length > 0) return `Schon in ${names.join(' und ')} übernommen. Hier entsteht eine zweite, unabhängige Kopie.`;
  return 'Schon in einen anderen Haushalt übernommen. Wenn ihr zusammen einkauft, lass dich dorthin einladen, statt alles doppelt anzulegen.';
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
