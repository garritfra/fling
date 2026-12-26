import hosts from '../../firebase/webHosts.json';

/**
 * Links that lead into Pudding: a shared recipe (`/r/{id}`) and an invitation (`/join/{code}`).
 *
 * Both open a small page from the Cloud Functions (functions/src/pages). In the Android app they open right away.
 */

/**
 * The addresses of the web app per Firebase project. New links use the first one. To move to another domain, add it in
 * front and keep the others, because their links are out in the world. `app.config.ts` cannot import TypeScript, so
 * they are in a JSON file.
 */
export const webHosts: Record<string, string[]> = hosts;

export type FlingLink = { type: 'recipe'; id: string } | { type: 'join'; code: string };

/** What a link ends with. Too long to guess, and different from the short code of an invitation. */
const TOKEN = '[0-9a-z]{20,64}';

/** The public addresses and the screens of the app they lead to. */
const paths: { type: FlingLink['type']; names: string[] }[] = [
  { type: 'recipe', names: ['r', 'shared-recipe'] },
  { type: 'join', names: ['join', 'invitation'] },
];

export function isLinkToken(value: string): boolean {
  return new RegExp(`^${TOKEN}$`).test(value);
}

/** A random UUID as a token: the same randomness, but shorter. */
export function tokenFromUuid(uuid: string): string {
  return BigInt(`0x${uuid.replace(/-/g, '')}`).toString(36).padStart(25, '0');
}

export const recipePath = (id: string) => `/r/${id}`;
/** The page of `recipePath`, but the app does not claim this address: for looking at the page itself. */
export const viewPath = (id: string) => `/view/${id}`;
export const joinPath = (code: string) => `/join/${code}`;

/** The screen of the app that a link opens. */
export function screenPath(link: FlingLink): `/shared-recipe/${string}` | `/invitation/${string}` {
  return link.type === 'recipe' ? `/shared-recipe/${link.id}` : `/invitation/${link.code}`;
}

/** Reads a path, a `fling://` address or a web address. Those of other websites are not links into Pudding. */
export function linkFromUrl(url: string, ownHosts: string[]): FlingLink | undefined {
  const match = url.trim().match(/^(?:https?:\/\/([^/?#]+)\/|fling:\/\/\/?|\/)([^?#]+)/i);
  if (!match || (match[1] && !ownHosts.includes(match[1].toLowerCase()))) return undefined;
  const [name, token, ...rest] = match[2].replace(/\/$/, '').split('/');
  const type = paths.find(({ names }) => names.includes(name))?.type;
  if (!type || !token || rest.length > 0 || !isLinkToken(token)) return undefined;
  return type === 'recipe' ? { type, id: token } : { type, code: token };
}

/** Google Play hands this over to the app after the installation, see `linkFromReferrer`. */
export function playReferrer(link: FlingLink | undefined, medium: string): string {
  const path = link && (link.type === 'recipe' ? recipePath(link.id) : joinPath(link.code));
  return `utm_source=fling&utm_medium=${medium}${path ? `&link=${path}` : ''}`;
}

export function linkFromReferrer(referrer: string): FlingLink | undefined {
  const path = referrer.match(/(?:^|&)link=([^&]+)/)?.[1];
  return path ? linkFromUrl(decodeURIComponent(path), []) : undefined;
}
