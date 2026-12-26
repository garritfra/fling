import type { ListLink } from '../../../schema/index.js';
import { translators, type Language } from '../../../src/i18n/core.js';
import { listLinkPath, screenPath } from '../../../src/lib/links.js';
import { webOrigin } from './app.js';
import { html, page } from './html.js';

/**
 * For the preview in a chat. Whoever opens the link is led on to the web app at once, because that is where a name is
 * enough. On Android, the app opens it instead if it is installed.
 */
export function listPage(token: string, link: ListLink | undefined, language: Language): string {
  const t = translators[language];
  const url = webOrigin + listLinkPath(token);
  const title = link ? t('shareList.title', { name: link.inviterName, list: link.listName }) : t('shareList.gone');
  const next = screenPath({ type: 'joinList', token });
  // Also leads on if the link no longer works: whoever is on the list already still gets there.
  return page({
    language,
    title,
    description: link && t('shareList.joinText'),
    url,
    next: token ? next : undefined,
    body: html`<main class="center"><h1>${title}</h1>
<p class="muted">${link ? t('shareList.joinText') : t('shareList.askForLink')}</p>
${token && html`<div class="actions"><a class="button primary" href="${next}">${t('page.openList')}</a></div>`}</main>`,
  });
}
