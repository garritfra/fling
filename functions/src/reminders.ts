import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import type { TokenMessage } from 'firebase-admin/messaging';
import { dueMessage, type Language } from './message.js';

/** Reminds everyone who uses a list of what is due on it, on the morning of that day. */

/** Same ID as in src/core/notifications.ts. */
const CHANNEL_ID = 'due';
/** In the time zone of each device. */
export const REMINDER_HOUR = 8;

const HOUR_MS = 3600_000;

/** The days on which it is now the hour of the reminder somewhere: from UTC-12 to UTC+14, in quarters of an hour. */
export function daysToRemind(now: Date): string[] {
  const days = new Set<string>();
  for (let offset = -12; offset <= 14; offset += 0.25) {
    const local = new Date(now.getTime() + offset * HOUR_MS);
    if (local.getUTCHours() === REMINDER_HOUR) days.add(local.toISOString().slice(0, 10));
  }
  return [...days];
}

/** The day in a time zone if it is the hour of the reminder there. */
export function dayToRemind(now: Date, timeZone: unknown): string | undefined {
  // Devices without one run a version of the app that does not know due dates.
  if (typeof timeZone !== 'string') return undefined;
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    }).formatToParts(now);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
    return Number(part('hour')) === REMINDER_HOUR ? `${part('year')}-${part('month')}-${part('day')}` : undefined;
  } catch {
    // Not a time zone this server knows.
    return undefined;
  }
}

/** All reminders for this hour. Meant to run once per hour. */
export async function reminders(db: Firestore, now: Date): Promise<TokenMessage[]> {
  const due = await db.collectionGroup('checklistItems').where('dueOn', 'in', daysToRemind(now)).get();

  const byList = new Map<string, DocumentSnapshot[]>();
  for (const entry of due.docs) {
    const household = entry.ref.parent.parent;
    if (!household || entry.get('checkedAt')) continue;
    const path = household.collection('checklists').doc(entry.get('checklistId')).path;
    byList.set(path, [...(byList.get(path) ?? []), entry]);
  }

  // Many lists have the same users.
  const devices = new Map<string, Promise<DocumentSnapshot[]>>();
  const devicesOf = (uid: string) => {
    const known = devices.get(uid) ?? db.collection(`users/${uid}/devices`).get().then(({ docs }) => docs);
    devices.set(uid, known);
    return known;
  };

  const messages = await Promise.all(
    [...byList].map(async ([path, entries]) => {
      const listRef = db.doc(path);
      const [list, household] = await db.getAll(listRef, listRef.parent.parent!);
      if (!list.exists) return [];
      const uids = new Set<string>([...(household.get('memberUids') ?? []), ...(list.get('share.guestUids') ?? [])]);
      const perUser = await Promise.all(
        [...uids].map(async (uid) => (await devicesOf(uid)).flatMap((device) => reminder(uid, device, list, entries, now) ?? [])),
      );
      return perUser.flat();
    }),
  );
  return messages.flat();
}

function reminder(
  uid: string,
  device: DocumentSnapshot,
  list: DocumentSnapshot,
  entries: DocumentSnapshot[],
  now: Date,
): TokenMessage | undefined {
  const today = dayToRemind(now, device.get('timeZone'));
  const texts = entries
    .filter((entry) => entry.get('dueOn') === today)
    // The latest first, as in the app.
    .sort((a, b) => b.get('createdAt').toMillis() - a.get('createdAt').toMillis())
    .map((entry) => String(entry.get('text')));
  if (!today || texts.length === 0) return undefined;
  const language: Language = device.get('language') === 'de' ? 'de' : 'en';
  return {
    token: device.id,
    // Not the name of the household: guests must not see it.
    notification: { title: String(list.get('name')), body: dueMessage(texts, language) },
    data: { uid, checklistId: list.id },
    android: {
      priority: 'high',
      // Nobody needs yesterday's reminder once the phone is back online.
      ttl: 12 * HOUR_MS,
      // Replaces itself if the schedule runs twice.
      notification: { channelId: CHANNEL_ID, tag: `due:${list.id}` },
    },
  };
}
