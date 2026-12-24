/**
 * One-time cleanup of households that everyone left before `deleteHouseholdWithoutMembers` existed.
 * Only lists them unless `--delete` is given. See "Cloud Functions" in docs/releasing.md.
 */
import { parseArgs } from 'node:util';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { deleteEmptyHousehold, findEmptyHouseholds } from './households.js';

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { project: { type: 'string' }, delete: { type: 'boolean' } } });
  if (!values.project) throw new Error('Pass the Firebase project ID with --project <id>');

  initializeApp({ projectId: values.project });
  const db = getFirestore();
  const ids = await findEmptyHouseholds(db);
  console.log(`Households without members in ${values.project}: ${ids.length}`);
  for (const id of ids) {
    if (!values.delete) console.log(id);
    else console.log(id, (await deleteEmptyHousehold(db, id)) ? 'deleted' : 'skipped, has members');
  }
  if (!values.delete && ids.length > 0) console.log('Nothing was deleted. Add --delete to delete them for good.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
