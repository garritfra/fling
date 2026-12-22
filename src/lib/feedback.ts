/**
 * Feedback becomes an issue in the app's repository. The app only prefills it; the user submits it
 * in the browser with their own GitHub account.
 *
 * The repository is public. The text therefore only contains technical details about the app and
 * device, nothing from the household (no names, no email, no ids). It is always in English, like
 * the rest of the repository.
 */
export const FEEDBACK_REPOSITORY = 'garritfra/fling';
/** Must exist in the repository: GitHub silently drops unknown labels. */
export const FEEDBACK_LABEL = 'feedback';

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

export function feedbackBody(info: FeedbackInfo): string {
  const update = info.updateId
    ? `Update ${info.updateId.slice(0, 8)}${info.updateCreatedAt ? ` from ${info.updateCreatedAt.toISOString().slice(0, 10)}` : ''}`
    : 'embedded build';
  return [
    '**What happened?**',
    '',
    '',
    '**What should have happened?**',
    '',
    '',
    '---',
    `App: Fling ${info.version} (${info.variant}), ${update}`,
    `Device: ${info.device}, ${info.system}`,
  ].join('\n');
}

/** Address that opens a new, prefilled issue on GitHub. */
export function feedbackUrl(info: FeedbackInfo): string {
  const query = `labels=${encodeURIComponent(FEEDBACK_LABEL)}&body=${encodeURIComponent(feedbackBody(info))}`;
  return `https://github.com/${FEEDBACK_REPOSITORY}/issues/new?${query}`;
}
