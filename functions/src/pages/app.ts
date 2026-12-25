import { joinPath, playReferrer, recipePath, webHosts, type FlingLink } from '../../../src/lib/links.js';

/** The Android app per Firebase project, as in app.config.ts. */
const PRODUCTION = 'fling-list';
const projectId = process.env.GCLOUD_PROJECT ?? PRODUCTION;
const packageName = projectId === PRODUCTION ? 'de.garritfra.fling' : 'de.garritfra.fling.dev';

export const webOrigin = `https://${webHosts[projectId]?.[0] ?? `${projectId}.web.app`}`;

/** `medium`: the page that leads to Google Play. It shows up in the statistics there. */
export function playUrl(link: FlingLink | undefined, medium: string): string {
  const referrer = encodeURIComponent(playReferrer(link, medium));
  return `https://play.google.com/store/apps/details?id=${packageName}&referrer=${referrer}`;
}

/** Opens the app on Android if it is installed, otherwise its page on Google Play. */
export function intentUrl(link: FlingLink, medium: string): string {
  const path = link.type === 'recipe' ? recipePath(link.id) : joinPath(link.code);
  const fallback = encodeURIComponent(playUrl(link, medium));
  return `intent:/${path}#Intent;scheme=fling;package=${packageName};S.browser_fallback_url=${fallback};end`;
}

export const isAndroid = (userAgent: string) => /Android/.test(userAgent);
/** The built-in browser of another app. It cannot open apps. */
export const isWebView = (userAgent: string) => /; wv\)/.test(userAgent);
