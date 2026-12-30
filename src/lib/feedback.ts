import type { Feedback } from '../../schema';

/**
 * Feedback is stored in Firestore. Those who prefer GitHub can open an issue in the app's repository instead: the app
 * only prefills it, the user submits it in the browser with their own account.
 *
 * Both only contain technical details about the app and device, nothing from the household (no names, no ids). They
 * are always in English, like the rest of the repository, which is public.
 */
export const FEEDBACK_REPOSITORY = 'garritfra/pudding';

/** The security rules reject anything longer. */
export const MAX_FEEDBACK_LENGTH = 5000;
const MAX_URL_LENGTH = 2000;
const MAX_DETAIL_LENGTH = 500;

export interface FeedbackInfo {
  version: string;
  /** "development" or "production" */
  variant: string;
  /** Id of the downloaded update; missing for the embedded build. */
  updateId?: string;
  updateCreatedAt?: Date;
  /** e.g. "Google Pixel 7" */
  device: string;
  /** e.g. "Android 16" */
  system: string;
}

function appText(info: FeedbackInfo): string {
  const update = info.updateId
    ? `Update ${info.updateId.slice(0, 8)}${info.updateCreatedAt ? ` from ${info.updateCreatedAt.toISOString().slice(0, 10)}` : ''}`
    : 'embedded build';
  return `Pudding ${info.version} (${info.variant}), ${update}`;
}

const deviceText = (info: FeedbackInfo) => `${info.device}, ${info.system}`;

export function feedbackBody(info: FeedbackInfo): string {
  return [
    '**What happened?**',
    '',
    '',
    '**What should have happened?**',
    '',
    '',
    '---',
    `App: ${appText(info)}`,
    `Device: ${deviceText(info)}`,
  ].join('\n');
}

/** Address that opens a new, prefilled issue on GitHub. Without a label: GitHub answers 404 to those who may not set one. */
export function feedbackUrl(info: FeedbackInfo): string {
  return `https://github.com/${FEEDBACK_REPOSITORY}/issues/new?body=${encodeURIComponent(feedbackBody(info))}`;
}

export type FeedbackInput =
  | { type: 'message'; text: string }
  | { type: 'crash'; text: string; error?: string }
  | { type: 'import'; url: string; error: string };

/** What is stored. `replyTo` only if the user allows a reply. */
export function feedbackRecord(
  input: FeedbackInput,
  info: FeedbackInfo,
  replyTo?: { uid: string; email: string },
): Omit<Feedback, 'createdAt'> {
  const error = input.type === 'message' ? undefined : input.error?.slice(0, MAX_DETAIL_LENGTH);
  return {
    type: input.type,
    ...(input.type === 'import'
      ? { url: input.url.slice(0, MAX_URL_LENGTH) }
      : // The page is what matters for an import, not the device.
        { text: input.text.trim().slice(0, MAX_FEEDBACK_LENGTH), device: deviceText(info).slice(0, MAX_DETAIL_LENGTH) }),
    ...(error ? { error } : {}),
    ...replyTo,
    app: appText(info).slice(0, MAX_DETAIL_LENGTH),
  };
}
