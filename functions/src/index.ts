import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentSnapshot } from 'firebase-admin/firestore';
import { getFunctions } from 'firebase-admin/functions';
import { getMessaging, type TokenMessage } from 'firebase-admin/messaging';
import { logger, setGlobalOptions } from 'firebase-functions';
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/firestore';
import { onRequest } from 'firebase-functions/https';
import { onSchedule } from 'firebase-functions/scheduler';
import { onTaskDispatched } from 'firebase-functions/tasks';
import { addToBurst, type Burst } from './burst.js';
import { feedbackMessage, type FeedbackData } from './feedback.js';
import { deleteEmptyHousehold, isEmptyHousehold } from './households.js';
import { addedMessage, type AddedItem, type Person } from './message.js';
import { servePage } from './pages/index.js';
import { reminders } from './reminders.js';
import { onInviteChange, onListChange, onRecipeChange } from './sharing.js';

const REGION = 'europe-west1';
/** Same ID as in src/core/notifications.ts. */
const CHANNEL_ID = 'shopping';
/** Clocks differ a little: a task must not find its own burst not due yet, since no other one follows. */
const CLOCK_TOLERANCE_MS = 5_000;
/** gRPC status: the document has changed since it was read. */
const FAILED_PRECONDITION = 9;
/** More messages than this cannot be sent at once. */
const MAX_MESSAGES = 500;

initializeApp();
const db = getFirestore();
setGlobalOptions({ region: REGION, maxInstances: 10 });

/** Only used by these functions; the security rules give nobody access. */
const burstRef = (householdId: string) => db.doc(`shoppingBursts/${householdId}`);

/** Deletes a household for good once the last member has left. The app cannot do it: leaving also works offline. */
export const deleteHouseholdWithoutMembers = onDocumentUpdated(
  { document: 'households/{householdId}', retry: true },
  async (event) => {
    if (!isEmptyHousehold(event.data?.after)) return;
    await deleteEmptyHousehold(db, event.params.householdId);
  },
);

/** Collects what is added to a shopping list and schedules the notification about it. */
export const collectAddedItem = onDocumentCreated('households/{householdId}/shoppingItems/{itemId}', async (event) => {
  const { householdId, itemId } = event.params;
  // Brought back with "Undo": nothing new for the others.
  if (event.data?.get('restored')) return;
  const household = await db.doc(`households/${householdId}`).get();
  if ((household.get('memberUids') ?? []).length < 2) return;

  const dueAt = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(burstRef(householdId));
    const burst = addToBurst(snapshot.data() as Burst | undefined, itemId, Date.now());
    transaction.set(burstRef(householdId), burst);
    return burst.dueAt;
  });
  await getFunctions()
    .taskQueue(`locations/${REGION}/functions/notifyAboutAddedItems`)
    .enqueue({ householdId }, { scheduleTime: new Date(dueAt) });
});

/** Runs once per addition. Only the last one of a burst finds it due, the others do nothing. */
export const notifyAboutAddedItems = onTaskDispatched<{ householdId: string }>(
  { retryConfig: { maxAttempts: 5, minBackoffSeconds: 30 } },
  async ({ data: { householdId } }) => {
    const snapshot = await burstRef(householdId).get();
    const burst = snapshot.data() as Burst | undefined;
    if (!burst || Date.now() < burst.dueAt - CLOCK_TOLERANCE_MS) return;

    const messages = await messagesFor(householdId, burst.itemIds);
    try {
      await burstRef(householdId).delete({ lastUpdateTime: snapshot.updateTime });
    } catch (error) {
      // Something was added in this moment. Its own task reports everything together.
      if ((error as { code?: unknown }).code === FAILED_PRECONDITION) return;
      throw error;
    }
    await send(messages);
  },
);

/** Reminds of entries that are due. Every hour, because the morning is at a different time in each time zone. */
export const remindOfDueEntries = onSchedule({ schedule: '0 * * * *', timeZone: 'UTC', retryCount: 3 }, async (event) => {
  // When it should have run: a late or repeated run still belongs to the same hour.
  await send(await reminders(db, new Date(event.scheduleTime)));
});

/** Tells the maintainers about new feedback: everyone with a document `maintainers/{uid}`, created by hand. */
export const notifyAboutFeedback = onDocumentCreated('feedback/{feedbackId}', async (event) => {
  const feedback = event.data?.data() as FeedbackData | undefined;
  if (!feedback) return;
  const maintainers = await db.collection('maintainers').listDocuments();
  const messages = await Promise.all(
    maintainers.map(async ({ id: uid }) => {
      const devices = await db.collection(`users/${uid}/devices`).get();
      return devices.docs.map((device): TokenMessage => ({
        token: device.id,
        notification: feedbackMessage(feedback, device.get('language') === 'de' ? 'de' : 'en'),
        data: { uid },
      }));
    }),
  );
  await send(messages.flat());
});

/** The public pages of shared recipes, invitations and lists. Firebase Hosting passes their addresses on, see firebase.json. */
export const pages = onRequest({ invoker: 'public' }, (request, response) => servePage(db, request, response));

/** Removes the page of a recipe that is no longer shared. Without `retry`, because the link has already stopped working. */
export const updateSharedRecipe = onDocumentWritten('households/{householdId}/recipes/{recipeId}', async (event) => {
  if (event.data) await onRecipeChange(db, event.data, event.params);
});

/** Keeps what the link of a list says up to date, and removes it once the list no longer names this link. */
export const updateListLink = onDocumentWritten('households/{householdId}/checklists/{checklistId}', async (event) => {
  if (event.data) await onListChange(db, event.data, event.params);
});

export const countUsedInvite = onDocumentUpdated('invites/{code}', async (event) => {
  if (event.data) await onInviteChange(db, event.params.code, event.data);
});

async function messagesFor(householdId: string, itemIds: string[]): Promise<TokenMessage[]> {
  const household = db.doc(`households/${householdId}`);
  const [householdDoc, peopleDocs, itemDocs] = await Promise.all([
    household.get(),
    household.collection('people').get(),
    db.getAll(...itemIds.map((id) => household.collection('shoppingItems').doc(id))),
  ]);
  // Removed or bought in the meantime: no longer worth a notification.
  const items = itemDocs.filter((doc) => doc.exists && !doc.get('checkedAt')).map((doc) => doc.data() as AddedItem);
  if (items.length === 0) return [];

  const ingredientIds = [...new Set(items.map((item) => item.ingredientId))];
  const ingredientDocs = await db.getAll(...ingredientIds.map((id) => household.collection('ingredients').doc(id)));
  const itemNames = new Map(ingredientDocs.filter((doc) => doc.exists).map((doc) => [doc.id, String(doc.get('name'))]));
  const people = new Map(peopleDocs.docs.map((doc) => [doc.id, doc.data() as Person]));

  const memberUids: string[] = householdDoc.get('memberUids') ?? [];
  const perMember = await Promise.all(
    memberUids.map(async (uid) => {
      const devices = await db.collection(`users/${uid}/devices`).get();
      return devices.docs.flatMap((device: DocumentSnapshot): TokenMessage[] => {
        const body = addedMessage(uid, items, people, itemNames, device.get('language') === 'de' ? 'de' : 'en');
        if (!body) return [];
        return [
          {
            token: device.id,
            notification: { title: String(householdDoc.get('name')), body },
            data: { householdId, uid },
            android: { priority: 'high', notification: { channelId: CHANNEL_ID } },
          },
        ];
      });
    }),
  );
  return perMember.flat();
}

/** Sends the messages and forgets devices on which the app no longer exists. */
async function send(messages: TokenMessage[]): Promise<void> {
  if (messages.length === 0) return;
  if (messages.length > MAX_MESSAGES) {
    await send(messages.slice(0, MAX_MESSAGES));
    return send(messages.slice(MAX_MESSAGES));
  }
  const { responses } = await getMessaging().sendEach(messages);
  await Promise.all(
    responses.map(async ({ error }, i) => {
      if (!error) return;
      const { token, data } = messages[i];
      if (error.code === 'messaging/registration-token-not-registered') {
        await db.doc(`users/${data!.uid}/devices/${token}`).delete();
      } else {
        logger.warn('Could not send a notification', error);
      }
    }),
  );
}
