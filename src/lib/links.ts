import hosts from '../../firebase/webHosts.json';

/**
 * Links that lead into Pudding: a shared recipe (`/r/{id}`), an invitation (`/join/{code}`), and a list to join
 * (`/l/{token}`).
 *
 * They open a small page from the Cloud Functions (functions/src/pages). In the Android app they open right away.
 * `/lists/{id}` is the address of a list itself. It only works for those who can use the list already.
 */

/**
 * The addresses of the web app per Firebase project. New links use the first one. To move to another domain, add it in
 * front and keep the others, because their links are out in the world. `app.config.ts` cannot import TypeScript, so
 * they are in a JSON file.
 */
export const webHosts: Record<string, string[]> = hosts;

export type FlingLink =
  | { type: 'recipe'; id: string }
  | { type: 'join'; code: string }
  | { type: 'joinList'; token: string }
  | { type: 'list'; id: string };

/** What a link ends with. Too long to guess, and different from the short code of an invitation. */
const TOKEN = '[0-9a-z]{20,64}';
/** The ID of a document in Firestore. */
const DOCUMENT_ID = '[0-9A-Za-z]{20}';

/** The public addresses and the screens of the app they lead to. */
const paths: { type: FlingLink['type']; names: string[] }[] = [
  { type: 'recipe', names: ['r', 'shared-recipe'] },
  { type: 'join', names: ['join', 'invitation'] },
  { type: 'joinList', names: ['l', 'shared-list'] },
  { type: 'list', names: ['lists'] },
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
export const listLinkPath = (token: string) => `/l/${token}`;

/** The screen of the app that a link opens. */
export function screenPath(
  link: FlingLink,
): `/shared-recipe/${string}` | `/invitation/${string}` | `/shared-list/${string}` | `/lists/${string}` {
  switch (link.type) {
    case 'recipe':
      return `/shared-recipe/${link.id}`;
    case 'join':
      return `/invitation/${link.code}`;
    case 'joinList':
      return `/shared-list/${link.token}`;
    case 'list':
      return `/lists/${link.id}`;
  }
}

/** Whether only someone with an account can open it. Lists can also be used with nothing but a name. */
export const needsAccount = (link: FlingLink) => link.type === 'recipe' || link.type === 'join';

/** Reads a path, a `fling://` address or a web address. Those of other websites are not links into Pudding. */
export function linkFromUrl(url: string, ownHosts: string[]): FlingLink | undefined {
  const match = url.trim().match(/^(?:https?:\/\/([^/?#]+)\/|fling:\/\/\/?|\/)([^?#]+)/i);
  if (!match || (match[1] && !ownHosts.includes(match[1].toLowerCase()))) return undefined;
  const [name, token, ...rest] = match[2].replace(/\/$/, '').split('/');
  const type = paths.find(({ names }) => names.includes(name))?.type;
  if (!type || !token || rest.length > 0) return undefined;
  if (type === 'list') return new RegExp(`^${DOCUMENT_ID}$`).test(token) ? { type, id: token } : undefined;
  if (!isLinkToken(token)) return undefined;
  if (type === 'joinList') return { type, token };
  return type === 'recipe' ? { type, id: token } : { type, code: token };
}

/** The address that is sent to others. */
export function publicPath(link: FlingLink): string {
  switch (link.type) {
    case 'recipe':
      return recipePath(link.id);
    case 'join':
      return joinPath(link.code);
    case 'joinList':
      return listLinkPath(link.token);
    case 'list':
      return screenPath(link);
  }
}

/** Google Play hands this over to the app after the installation, see `linkFromReferrer`. */
export function playReferrer(link: FlingLink | undefined, medium: string): string {
  const path = link && publicPath(link);
  return `utm_source=fling&utm_medium=${medium}${path ? `&link=${path}` : ''}`;
}

export function linkFromReferrer(referrer: string): FlingLink | undefined {
  const path = referrer.match(/(?:^|&)link=([^&]+)/)?.[1];
  return path ? linkFromUrl(decodeURIComponent(path), []) : undefined;
}
