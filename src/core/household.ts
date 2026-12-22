import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocFromServer,
  getDocsFromCache,
  getDocsFromServer,
  setDoc,
  updateDoc,
  writeBatch,
} from '@react-native-firebase/firestore';
import { Invite, type Household, type Person, type WithId } from '../../schema';
import { seedNewHousehold } from '../catalog/seed';
import { db, fireAndForget } from './firebase';
import { householdCollection, householdRef, inviteRef } from './paths';

const defaultModules = ['shopping', 'recipes'];

/** Haushalt mit einer Person für den Nutzer anlegen. Beim ersten Login geschieht das automatisch. */
export function createHousehold(uid: string, displayName: string, name = `Haushalt von ${displayName}`): string {
  const ref = doc(collection(db, 'households'));
  const household: Household = {
    name,
    memberUids: [uid],
    activeModules: defaultModules,
    labelsSeeded: true,
    createdAt: Timestamp.now(),
  };
  // Getrennte Schreibvorgänge statt eines Batches: Die Rule für Unterkollektionen prüft per get(),
  // dass der Haushalt bereits existiert. Die Reihenfolge bleibt auch offline erhalten.
  fireAndForget(setDoc(ref, household));
  addPerson(ref.id, { displayName, uid });
  fireAndForget(seedNewHousehold(ref.id));
  return ref.id;
}

/**
 * Lässt sich der Haushalt jetzt öffnen? Ohne Netz geht das nur, wenn er auf diesem Gerät schon
 * einmal geladen war – sonst bliebe die App nach dem Wechsel leer.
 */
export async function canOpenHousehold(householdId: string, uid: string): Promise<boolean> {
  const people = householdCollection(householdId, 'people');
  try {
    const cached = await getDocsFromCache(people);
    if (cached.docs.some((person) => person.data().uid === uid)) return true;
  } catch {
    // Nichts im Cache: Der Server entscheidet.
  }
  try {
    await getDocsFromServer(people);
    return true;
  } catch {
    return false;
  }
}

export function renameHousehold(householdId: string, name: string): void {
  fireAndForget(updateDoc(householdRef(householdId), { name }));
}

/** Modul für den ganzen Haushalt ein- oder ausschalten (Eintrag in `activeModules`). */
export function setModuleActive(householdId: string, moduleId: string, active: boolean): void {
  fireAndForget(
    updateDoc(householdRef(householdId), { activeModules: active ? arrayUnion(moduleId) : arrayRemove(moduleId) }),
  );
}

// ---------------------------------------------------------------------------
// Personen
// ---------------------------------------------------------------------------

export function addPerson(householdId: string, person: Person): string {
  const ref = doc(householdCollection(householdId, 'people'));
  fireAndForget(setDoc(ref, person));
  return ref.id;
}

export function renamePerson(householdId: string, personId: string, displayName: string): void {
  fireAndForget(updateDoc(doc(householdCollection(householdId, 'people'), personId), { displayName }));
}

/** Eine bestehende Person (z. B. Gast) mit dem eigenen Account verknüpfen. Alle Einträge gehören damit ihr. */
export function claimPerson(householdId: string, personId: string, uid: string): void {
  fireAndForget(updateDoc(doc(householdCollection(householdId, 'people'), personId), { uid }));
}

// ---------------------------------------------------------------------------
// Einladungen
// ---------------------------------------------------------------------------

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O und 1/I
const INVITE_LENGTH = 6;
const INVITE_VALIDITY_HOURS = 4;

function randomCode(): string {
  let code = '';
  for (let i = 0; i < INVITE_LENGTH; i++) {
    code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
  }
  return code;
}

export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Erzeugt einen kurzen Code, gültig für wenige Stunden. Braucht Netz (wird vom Server bestätigt). */
export async function createInvite(householdId: string, uid: string): Promise<WithId<Invite>> {
  const invite: Invite = {
    householdId,
    createdBy: uid,
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_VALIDITY_HOURS * 3600_000),
  };
  const code = randomCode();
  // Offline würde setDoc nie auflösen – nach kurzer Zeit abbrechen.
  await Promise.race([
    setDoc(inviteRef(code), invite),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Zeitüberschreitung')), 10_000)),
  ]);
  return { ...invite, id: code };
}

export class JoinError extends Error {}

/**
 * Tritt dem Haushalt des Codes bei und liefert dessen ID. Die bisherigen Haushalte (`households`)
 * bleiben bestehen.
 */
export async function joinHousehold(code: string, uid: string, households: WithId<Household>[]): Promise<string> {
  let snapshot;
  try {
    snapshot = await getDocFromServer(inviteRef(code));
  } catch {
    throw new JoinError('Keine Verbindung. Zum Beitreten wird Internet benötigt.');
  }
  const parsed = Invite.safeParse(snapshot.data());
  if (!snapshot.exists() || !parsed.success) throw new JoinError('Diesen Code gibt es nicht.');
  const invite = parsed.data;
  if (invite.usedAt) throw new JoinError('Dieser Code wurde schon verwendet.');
  if (invite.expiresAt.toMillis() < Date.now()) throw new JoinError('Dieser Code ist abgelaufen.');
  if (households.some((h) => h.id === invite.householdId)) {
    throw new JoinError('Du bist bereits Mitglied in diesem Haushalt.');
  }

  const batch = writeBatch(db);
  batch.update(householdRef(invite.householdId), { memberUids: arrayUnion(uid), inviteCode: code });
  batch.update(inviteRef(code), { usedAt: Timestamp.now() });
  try {
    await batch.commit();
  } catch {
    throw new JoinError('Beitritt fehlgeschlagen. Ist der Code noch gültig?');
  }

  return invite.householdId;
}

/** Haushalt verlassen. Das letzte Mitglied löscht ihn dabei (Soft Delete). */
export function leaveHousehold(household: WithId<Household>, uid: string): void {
  const isLastMember = household.memberUids.length <= 1;
  fireAndForget(
    updateDoc(householdRef(household.id), {
      memberUids: arrayRemove(uid),
      ...(isLastMember ? { deletedAt: Timestamp.now() } : {}),
    }),
  );
}
