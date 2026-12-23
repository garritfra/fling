import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';

/**
 * Has everyone left? The security rules let nobody join such a household again. Households of the old
 * app have no `memberUids` at all and never count as empty.
 */
export function isEmptyHousehold(household: DocumentSnapshot | undefined): boolean {
  const memberUids: unknown = household?.get('memberUids');
  return Array.isArray(memberUids) && memberUids.length === 0;
}

export async function findEmptyHouseholds(db: Firestore): Promise<string[]> {
  const { docs } = await db.collection('households').where('memberUids', '==', []).get();
  return docs.map((doc) => doc.id);
}

/**
 * Deletes a household without members and everything under it. Returns false if it has members. Can be
 * repeated after an interruption, also if the household itself is already gone.
 */
export async function deleteEmptyHousehold(db: Firestore, householdId: string): Promise<boolean> {
  const ref = db.doc(`households/${householdId}`);
  const household = await ref.get();
  if (household.exists && !isEmptyHousehold(household)) return false;
  await db.recursiveDelete(ref);
  return true;
}
