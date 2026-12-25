import { uuid } from 'expo';
import { tokenFromUuid } from '../lib/links';

/** For a link that works for everyone who has it. Not a Firestore ID: on Android, those could be predicted. */
export function newLinkToken(): string {
  return tokenFromUuid(uuid.v4());
}
