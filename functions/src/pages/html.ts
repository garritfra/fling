import { createHash } from 'node:crypto';
import type { Language } from '../../../src/i18n/core.js';
import { translators } from '../../../src/i18n/core.js';
import { script } from './script.js';
import { style } from './style.js';

/**
 * The pages share their address with the web app, where people are signed in. Text that others wrote must therefore
 * never be read as HTML: `html` escapes everything that is not `Html` itself, and the policy below only allows the
 * one script and style of these pages.
 */
export class Html {
  constructor(readonly value: string) {}
}

type Content = Html | string | number | false | undefined | Content[];

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function render(content: Content): string {
  if (content instanceof Html) return content.value;
  if (Array.isArray(content)) return content.map(render).join('');
  if (content === false || content === undefined) return '';
  return String(content).replace(/[&<>"']/g, (character) => entities[character]);
}

export function html(strings: TemplateStringsArray, ...values: Content[]): Html {
  return new Html(strings.reduce((result, part, index) => result + render(values[index - 1]) + part));
}

/** Data in a script tag, where entities are not decoded. `<` would be enough to end the tag. */
export function jsonScript(type: string, data: unknown): Html {
  const json = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return new Html(`<script type="${type}">${json}</script>`);
}

const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

export const securityHeaders = {
  'Content-Security-Policy': [
    `default-src 'none'`,
    `script-src ${hash(script)}`,
    `style-src ${hash(style)}`,
    `img-src 'self'`,
    `form-action 'self'`,
    `base-uri 'none'`,
    `frame-ancestors 'none'`,
  ].join('; '),
  // The address is all it takes to see a recipe or to join a household.
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

/** A screen of the web app that needs no account. */
const PRIVACY_URL = '/privacy';
/** Not shown as long as there is none. */
const IMPRINT_URL: string | undefined = undefined;

export interface Page {
  language: Language;
  title: string;
  /** For the preview in a chat. */
  description?: string;
  /** Absolute address, for the preview. */
  url: string;
  /** Only the page about Pudding may be found with a search engine. */
  indexed?: boolean;
  body: Html;
  /** Line above the links at the end. */
  footer?: Html;
  reportUrl?: string;
  /** Where the browser goes right away. The preview in a chat stays here. */
  next?: string;
}

export function page({ language, title, description, url, indexed, body, footer, reportUrl, next }: Page): string {
  const t = translators[language];
  const image = new URL('/icon-512.png', url).href;
  return html`<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
${next && html`<meta http-equiv="refresh" content="0;url=${next}">`}
${!indexed && html`<meta name="robots" content="noindex">`}
${description && html`<meta name="description" content="${description}"><meta property="og:description" content="${description}">`}
<meta property="og:title" content="${title}">
<meta property="og:site_name" content="Pudding">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/icon-192.png">
<style>${new Html(style)}</style>
</head>
<body>
<header><a href="/about"><img src="/icon-192.png" width="32" height="32" alt="">Pudding</a></header>
${body}
<footer>
${footer && html`<p>${footer}</p>`}
<p class="links">
${reportUrl && html`<a href="${reportUrl}" rel="nofollow">${t('page.report')}</a>`}
<a href="${PRIVACY_URL}">${t('page.privacy')}</a>
${IMPRINT_URL && html`<a href="${IMPRINT_URL}">${t('page.imprint')}</a>`}
</p>
</footer>
<script>${new Html(script)}</script>
</body>
</html>
`.value;
}
