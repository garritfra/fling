import { t } from '../i18n/core';
import { showToast } from './messages';

/** Not every browser has a share sheet. Without one, the text is copied. */
export async function shareText(message: string): Promise<void> {
  if (typeof navigator.share === 'function') {
    // Fails if the user closes the share sheet.
    await navigator.share({ text: message }).catch(() => {});
    return;
  }
  await navigator.clipboard.writeText(message);
  showToast(t('common.copied'));
}
