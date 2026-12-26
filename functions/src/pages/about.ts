import { translators, type Language } from '../../../src/i18n/core.js';
import { playUrl, webOrigin } from './app.js';
import { html, page } from './html.js';

/** What Pudding is, for everyone who finds it through a shared recipe or a search engine. */
export function aboutPage(language: Language): string {
  const t = translators[language];
  const parts = [
    ['page.aboutList', 'page.aboutListText'],
    ['page.aboutRecipes', 'page.aboutRecipesText'],
    ['page.aboutFree', 'page.aboutFreeText'],
  ] as const;
  return page({
    language,
    title: `Pudding: ${t('page.tagline')}`,
    description: t('page.aboutListText'),
    url: `${webOrigin}/about`,
    indexed: true,
    body: html`<main>
<h1>${t('page.aboutTitle')}</h1>
<p class="muted">${t('page.tagline')}</p>
<div class="actions">
<a class="button primary" href="${playUrl(undefined, 'about')}">${t('page.getApp')}</a>
<a class="button" href="/">${t('page.openWeb')}</a>
</div>
${parts.map(([title, text]) => html`<div class="part"><h2>${t(title)}</h2></div><p>${t(text)}</p>`)}
</main>`,
  });
}
