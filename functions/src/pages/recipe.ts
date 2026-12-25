import type { SharedRecipe } from '../../../schema/index.js';
import { translators, type Language } from '../../../src/i18n/core.js';
import { recipePath, screenPath } from '../../../src/lib/links.js';
import { formatNumber } from '../../../src/lib/units.js';
import { formatDuration, parseDuration } from '../../../src/modules/recipes/duration.js';
import { parseRecipeLine } from '../../../src/modules/recipes/ingredientLine.js';
import { sourceHost } from '../../../src/modules/recipes/importRecipe.js';
import { displayIngredient, scaleFactor } from '../../../src/modules/recipes/scaling.js';
import { fromSharedRecipe, isFromWebsite } from '../../../src/modules/recipes/sharing.js';
import { intentUrl, playUrl, webOrigin } from './app.js';
import { html, jsonScript, page, type Html } from './html.js';

/** The page has the amounts for this many servings. More would only make it larger. */
const MIN_SERVINGS_SHOWN = 12;
const MAX_SERVINGS_SHOWN = 48;

const servingsText = (servings: number, language: Language) =>
  servings === 1
    ? translators[language]('recipe.oneServing')
    : translators[language]('recipe.servingsCount', { amount: formatNumber(servings, language) });

/** How many servings can be chosen, `undefined` if the base does not fit the buttons. */
function maxServings(base: number): number | undefined {
  if (!Number.isInteger(base) || base > MAX_SERVINGS_SHOWN) return undefined;
  return Math.min(MAX_SERVINGS_SHOWN, Math.max(MIN_SERVINGS_SHOWN, base * 3));
}

function ingredientRow(raw: string, base: number, max: number | undefined, language: Language): Html {
  const entry = { ...parseRecipeLine(raw), raw };
  const { amount, name, note } = displayIngredient(entry, 1, language);
  const amounts =
    max !== undefined && amount !== ''
      ? Array.from({ length: max }, (_, i) => displayIngredient(entry, scaleFactor(i + 1, base), language).amount)
      : undefined;
  return html`<li><label><input type="checkbox"><span>${
    amount && html`<b${amounts ? html` data-amounts="${JSON.stringify(amounts)}"` : ''}>${amount}</b> `
  }${name}${note && html`<span>, ${note}</span>`}</span></label></li>`;
}

export function recipePage(id: string, recipe: SharedRecipe, language: Language): string {
  const t = translators[language];
  const link = { type: 'recipe', id } as const;
  const { name, description, servings, ingredients, steps, source } = recipe;
  const minutes = parseDuration(recipe.totalTime);
  const max = maxServings(servings);
  const foreign = isFromWebsite({ isBasedOn: source });
  const host = foreign ? sourceHost(source) : undefined;
  // The preview is part of a conversation between people who share a language, so it is in that of the recipe.
  const preview = [
    minutes !== undefined && formatDuration(minutes),
    servingsText(servings, recipe.language),
    ingredients.length > 0 && translators[recipe.language]('page.ingredientCount', { count: ingredients.length }),
  ];

  const body = html`<main id="recipe" class="recipe">
<h1 lang="${recipe.language}">${name}</h1>
${minutes !== undefined && html`<p class="muted">${formatDuration(minutes)}</p>`}
${description && html`<p class="note" lang="${recipe.language}">${description}</p>`}
<div class="columns">
<section>
<div class="part"><h2>${t('recipe.ingredients')}</h2>
${
  max === undefined
    ? html`<span class="muted">${servingsText(servings, language)}</span>`
    : html`<div class="servings" id="servings" role="group" aria-label="${t('recipe.servings')}" data-base="${servings}" data-max="${max}">
<span class="muted">${t('recipe.servings')}</span>
<button type="button" aria-label="${t('stepper.less')}" hidden>−</button><output>${servings}</output><button type="button" aria-label="${t('stepper.more')}" hidden>+</button>
</div>`
}</div>
<ul class="ingredients" lang="${recipe.language}">${ingredients.map((raw) => ingredientRow(raw, servings, max, recipe.language))}</ul>
</section>
<section>
${
  steps.length > 0 &&
  html`<div class="part"><h2>${t('recipe.steps')}</h2></div>
<ol class="steps" lang="${recipe.language}">${steps.map((step) => html`<li>${step}</li>`)}</ol>`
}
${
  foreign && host
    ? html`<div class="part"><h2>${t('recipe.steps')}</h2></div><p>${t('page.originalText')}</p>
<a class="button" href="${source}" rel="nofollow noopener">${t('page.original', { host })}</a>`
    : source && html`<p class="muted">${t('page.source', { source })}</p>`
}
</section>
</div>
</main>
<div class="bar"><div>
<button class="button" type="button" id="copy" data-done="${t('common.copied')}" hidden>${t('page.copy')}</button>
<a class="button primary" id="save" href="${screenPath(link)}">${t('page.save')}</a>
</div></div>
<dialog id="choice" aria-labelledby="choice-title">
<h2 id="choice-title">${t('page.saveTitle', { name })}</h2>
<p class="muted">${t('page.saveText')}</p>
<div class="actions">
<a class="button primary" id="app" href="${playUrl(link, 'recipe')}" data-intent="${intentUrl(link, 'recipe')}">${t('page.getApp')}</a>
<a class="button" href="${screenPath(link)}">${t('page.inBrowser')}</a>
<button class="button plain" type="button" id="later">${t('common.notNow')}</button>
</div>
</dialog>
${jsonScript('application/ld+json', fromSharedRecipe(recipe))}`;

  const [before, after] = t('page.footer').split('{fling}');
  return page({
    language,
    title: name,
    description: preview.filter(Boolean).join(' · '),
    url: webOrigin + recipePath(id),
    body,
    footer: html`${before}<a href="/about">Fling</a>${after}`,
    reportUrl: `${recipePath(id)}/report`,
  });
}

export function goneRecipePage(id: string, language: Language): string {
  const t = translators[language];
  return page({
    language,
    title: t('page.goneTitle'),
    url: webOrigin + recipePath(id),
    body: html`<main class="center"><h1>${t('page.goneTitle')}</h1><p class="muted">${t('page.goneText')}</p></main>`,
  });
}

export function reportPage(id: string, name: string, language: Language): string {
  const t = translators[language];
  return page({
    language,
    title: t('page.report'),
    url: webOrigin + recipePath(id),
    body: html`<main><h1>${t('page.report')}</h1><p><b>${name}</b></p><p>${t('page.reportText')}</p>
<form method="post" action="${recipePath(id)}/report">
<label class="field">${t('page.reportWhat')}<textarea name="text" required maxlength="4000"></textarea></label>
<label class="field">${t('page.reportEmail')}<input name="email" type="email" maxlength="200" autocomplete="email"></label>
<button class="button primary" type="submit">${t('page.reportSend')}</button>
</form></main>`,
  });
}

export function reportedPage(id: string, language: Language): string {
  const t = translators[language];
  return page({
    language,
    title: t('page.reported'),
    url: webOrigin + recipePath(id),
    body: html`<main class="center"><h1>${t('page.reported')}</h1><p class="muted">${t('page.reportedText')}</p></main>`,
  });
}
