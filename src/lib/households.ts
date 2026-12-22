import type { Household, WithId } from '../../schema';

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
