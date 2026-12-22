/**
 * Feedback wird ein Issue im Repository der App. Die App füllt es nur vor; abgeschickt wird im
 * Browser, mit dem eigenen GitHub-Konto.
 *
 * Das Repository ist öffentlich. In den Text kommen deshalb nur technische Angaben zu App und
 * Gerät – nichts aus dem Haushalt (keine Namen, keine E-Mail, keine IDs).
 */
export const FEEDBACK_REPOSITORY = 'garritfra/fling';
/** Muss es im Repository geben – unbekannte Labels lässt GitHub stillschweigend weg. */
export const FEEDBACK_LABEL = 'feedback';

export interface FeedbackInfo {
  version: string;
  /** "development" oder "production" */
  variant: string;
  /** Kennung des nachgeladenen Updates; fehlt beim eingebauten Stand. */
  updateId?: string;
  updateCreatedAt?: Date;
  /** z. B. "Google Pixel 7" */
  device: string;
  /** z. B. "Android 16" */
  system: string;
}

export function feedbackBody(info: FeedbackInfo): string {
  const update = info.updateId
    ? `Update ${info.updateId.slice(0, 8)}${info.updateCreatedAt ? ` vom ${info.updateCreatedAt.toISOString().slice(0, 10)}` : ''}`
    : 'eingebauter Stand';
  return [
    '**Was ist passiert?**',
    '',
    '',
    '**Was hätte passieren sollen?**',
    '',
    '',
    '---',
    `App: Fling ${info.version} (${info.variant}), ${update}`,
    `Gerät: ${info.device}, ${info.system}`,
  ].join('\n');
}

/** Adresse, die auf GitHub ein neues, vorausgefülltes Issue öffnet. */
export function feedbackUrl(info: FeedbackInfo): string {
  const query = `labels=${encodeURIComponent(FEEDBACK_LABEL)}&body=${encodeURIComponent(feedbackBody(info))}`;
  return `https://github.com/${FEEDBACK_REPOSITORY}/issues/new?${query}`;
}
