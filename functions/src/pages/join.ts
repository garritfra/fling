import type { Invite } from '../../../schema/index.js';
import { translators, type Language } from '../../../src/i18n/core.js';
import { joinPath, screenPath } from '../../../src/lib/links.js';
import { intentUrl, isAndroid, isWebView, playUrl, webOrigin } from './app.js';
import { html, page, type Html } from './html.js';

/** Opening the page does not use up the invitation, so the preview of a chat does no harm. */
export function joinPage(code: string, invite: Invite | undefined, language: Language, userAgent: string, now: number): string {
  const t = translators[language];
  const url = webOrigin + joinPath(code);
  const message = (title: string, rest: Html, description?: string) =>
    page({ language, title, description, url, body: html`<main class="center"><h1>${title}</h1>${rest}</main>` });

  const problem = !invite
    ? 'invitation.unknown'
    : invite.usedAt
      ? 'invitation.used'
      : invite.expiresAt.toMillis() < now
        ? 'invitation.expired'
        : undefined;
  if (!invite || problem) {
    const hint = invite?.inviterName ? t('invitation.askName', { name: invite.inviterName }) : t('invitation.ask');
    return message(t(problem ?? 'invitation.unknown'), html`<p class="muted">${hint}</p>`);
  }

  const title =
    invite.inviterName && invite.householdName
      ? t('invitation.title', { name: invite.inviterName, household: invite.householdName })
      : t('invitation.unnamed');
  const date = new Date(invite.expiresAt.toMillis()).toLocaleDateString(language === 'de' ? 'de-DE' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Berlin',
  });
  const link = { type: 'join', code } as const;
  const android = isAndroid(userAgent);
  const appUrl = isWebView(userAgent) ? playUrl(link, 'invitation') : intentUrl(link, 'invitation');
  return message(
    title,
    html`<p class="muted">${t('invitation.text')}</p>
<div class="actions">
${android && html`<a class="button primary" href="${appUrl}">${t('page.joinApp')}</a>`}
<a class="button${android ? '' : ' primary'}" href="${screenPath(link)}">${t('page.joinBrowser')}</a>
</div>
<p class="muted"><small>${t('invite.validUntil', { date })}</small></p>`,
    t('page.tagline'),
  );
}
