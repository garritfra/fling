import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** What a goal can look like. The words are for goals that nobody chose an icon for, in both languages. */
const ICONS = [
  ['flag-outline', /^$/],
  ['airplane-outline', /trip|travel|holiday|vacation|flight|iceland|reise|urlaub|flug|island|japan/i],
  ['umbrella-outline', /emergency|rainy|notgroschen|notfall|reserve|rücklage/i],
  ['heart-outline', /wedding|hochzeit|ring|honeymoon|flitter/i],
  ['home-outline', /house|home|mortgage|flat|haus|wohnung|tilgung|miete/i],
  ['hammer-outline', /roof|repair|renovat|kitchen|bath|dach|reparatur|renovier|küche|bad\b|umbau/i],
  ['car-outline', /\bcar\b|auto|reifen/i],
  ['bicycle-outline', /bike|bicycle|fahrrad|\brad\b/i],
  ['sunny-outline', /solar|\bpv\b|garden|garten|sommer|summer/i],
  ['trail-sign-outline', /hike|hiking|mountain|kiliman|wander|berg|alpen/i],
  ['happy-outline', /baby|child|kids|kind/i],
  ['paw-outline', /\bdog\b|\bcat\b|\bpet\b|hund|katze|tierarzt/i],
  ['school-outline', /school|stud(y|ies)|course|schule|studium|kurs|ausbildung/i],
  ['laptop-outline', /laptop|computer|phone|camera|handy|kamera/i],
  ['gift-outline', /gift|christmas|birthday|geschenk|weihnacht|geburtstag/i],
  ['receipt-outline', /tax|insurance|bill|steuer|versicherung|rechnung/i],
] as const satisfies readonly (readonly [IconName, RegExp])[];

export const GOAL_ICONS: readonly IconName[] = ICONS.map(([name]) => name);

/** The chosen one, or one that fits the name. */
export function iconOf({ name, icon }: { name: string; icon?: string }): IconName {
  return GOAL_ICONS.find((known) => known === icon) ?? ICONS.find(([, words]) => words.test(name))?.[0] ?? 'flag-outline';
}
