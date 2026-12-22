import type { Household, WithId } from '../../schema';

/** Alle nicht gelöschten Haushalte, der älteste zuerst. */
export function openHouseholds(households: WithId<Household>[]): WithId<Household>[] {
  return households
    .filter((h) => !h.deletedAt)
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.id.localeCompare(b.id));
}

/** Der erste bevorzugte Haushalt, den es (noch) gibt, sonst der älteste. */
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
