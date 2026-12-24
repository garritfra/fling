import { collection, doc, getDocsFromServer, query, setDoc, Timestamp, where } from '@react-native-firebase/firestore';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Linking, Platform } from 'react-native';
import { feedbackRecord, feedbackUrl, type FeedbackInfo, type FeedbackInput } from '../lib/feedback';
import { auth, commitInBatches, db } from './firebase';

function deviceInfo(): Pick<FeedbackInfo, 'device' | 'system'> {
  if (Platform.OS === 'android') {
    const { Manufacturer, Model, Release } = Platform.constants;
    return { device: `${Manufacturer} ${Model}`, system: `Android ${Release}` };
  }
  if (Platform.OS === 'ios') {
    return { device: Platform.isPad ? 'iPad' : 'iPhone', system: `iOS ${Platform.Version}` };
  }
  if (Platform.OS === 'web') return { device: 'Browser', system: navigator.userAgent };
  return { device: Platform.OS, system: String(Platform.Version ?? '') };
}

function feedbackInfo(): FeedbackInfo {
  return {
    version: Constants.expoConfig?.version ?? '?',
    variant: String(Constants.expoConfig?.extra?.variant ?? '?'),
    ...(Updates.updateId && !Updates.isEmbeddedLaunch ? { updateId: Updates.updateId } : {}),
    ...(Updates.createdAt && !Updates.isEmbeddedLaunch ? { updateCreatedAt: Updates.createdAt } : {}),
    ...deviceInfo(),
  };
}

/** Opens a new GitHub issue in the browser, prefilled with details about the app and device. */
export function openGitHubIssue(): Promise<void> {
  return Linking.openURL(feedbackUrl(feedbackInfo()));
}

const feedbackCollection = () => collection(db, 'feedback');

/** The security rules only accept feedback from accounts. A crash can also happen before signing in. */
export const canSendFeedback = () => auth.currentUser !== null;

/** Where a reply would go. */
export const replyAddress = () => auth.currentUser?.email ?? undefined;

/**
 * Stores feedback. Do not await it in the UI: offline, it is sent later and the promise only resolves then. It rejects if
 * the server refuses the feedback, e.g. because the security rules of this version are not deployed yet.
 */
export function sendFeedback(input: FeedbackInput, mayReply = false): Promise<void> {
  const user = auth.currentUser;
  const replyTo = mayReply && user?.email ? { uid: user.uid, email: user.email } : undefined;
  return setDoc(doc(feedbackCollection()), {
    ...feedbackRecord(input, feedbackInfo(), replyTo),
    createdAt: Timestamp.now(),
  });
}

/** When deleting the account. The rest of the feedback is anonymous. */
export async function deleteFeedback(uid: string): Promise<void> {
  try {
    const feedback = await getDocsFromServer(query(feedbackCollection(), where('uid', '==', uid)));
    await commitInBatches(feedback.docs.map((d) => (batch) => void batch.delete(d.ref)));
  } catch (error) {
    // The web app can be ahead of the security rules. Without them, there is no feedback to delete either.
    if ((error as { code?: string }).code?.endsWith('permission-denied')) return;
    throw error;
  }
}
