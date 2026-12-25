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

/**
 * Sends a link with a short text, or copies the link. Returns `false` if the browser did not allow either: some only do
 * so right after a tap, and creating a link takes a moment.
 */
export async function shareLink(text: string, url: string): Promise<boolean> {
  try {
    if (typeof navigator.share === 'function') await navigator.share({ text, url });
    else {
      await navigator.clipboard.writeText(url);
      showToast(t('common.linkCopied'));
    }
    return true;
  } catch (error) {
    // The user closed the share sheet.
    return (error as { name?: string }).name === 'AbortError';
  }
}
