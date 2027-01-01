import { describe, expect, it } from 'vitest';
import {
  isLinkToken,
  joinPath,
  linkFromReferrer,
  linkFromUrl,
  playReferrer,
  publicPath,
  recipePath,
  screenPath,
  tokenFromUuid,
  webHosts,
  type FlingLink,
} from '../../src/lib/links';

const token = 'a1b2c3d4e5f6g7h8i9j0k1l2m';
const listId = 'AbCdEfGhIjKlMnOpQrSt';
const hosts = ['fling-list.web.app'];

describe('Tokens', () => {
  it('are always the same length and recognized', () => {
    for (const uuid of ['00000000-0000-4000-8000-000000000000', 'ffffffff-ffff-4fff-bfff-ffffffffffff']) {
      expect(tokenFromUuid(uuid)).toHaveLength(25);
      expect(isLinkToken(tokenFromUuid(uuid))).toBe(true);
    }
  });

  it('differ from short codes', () => {
    expect(isLinkToken('ABC234')).toBe(false);
  });
});

describe('linkFromUrl', () => {
  it('reads web addresses, app addresses and paths', () => {
    const recipe = { type: 'recipe', id: token };
    expect(linkFromUrl(`https://fling-list.web.app/r/${token}`, hosts)).toEqual(recipe);
    expect(linkFromUrl(` https://FLING-list.web.app/r/${token}/?utm_source=x#top `, hosts)).toEqual(recipe);
    expect(linkFromUrl(`fling://r/${token}`, hosts)).toEqual(recipe);
    expect(linkFromUrl(`/shared-recipe/${token}`, hosts)).toEqual(recipe);
    expect(linkFromUrl(`/join/${token}`, hosts)).toEqual({ type: 'join', code: token });
    expect(linkFromUrl(`https://fling-list.web.app/l/${token}`, hosts)).toEqual({ type: 'joinList', token });
    expect(linkFromUrl(`https://fling-list.web.app/lists/${listId}`, hosts)).toEqual({ type: 'list', id: listId });
  });

  it('reads the links of every domain of the web app', () => {
    const own = webHosts['fling-list'];
    expect(own).toContain('fling-list.web.app');
    for (const host of own) {
      expect(linkFromUrl(`https://${host}/join/${token}`, own), host).toEqual({ type: 'join', code: token });
    }
  });

  it('ignores everything else', () => {
    for (const url of [
      `https://example.org/r/${token}`,
      `https://fling-list.web.app.example.org/r/${token}`,
      `https://fling-list.web.app/r/${token}/report`,
      `https://fling-list.web.app/view/${token}`,
      'https://fling-list.web.app/r/short',
      '/join',
      '/recipe/abc',
      '/lists',
      '/lists/abc',
      `/l/${listId}`,
      'soup',
    ]) {
      expect(linkFromUrl(url, hosts), url).toBeUndefined();
    }
  });

  it.each<FlingLink>([
    { type: 'recipe', id: token },
    { type: 'join', code: token },
    { type: 'joinList', token },
    { type: 'list', id: listId },
  ])('reads the addresses of a link again: $type', (link) => {
    expect(linkFromUrl(screenPath(link), [])).toEqual(link);
    expect(linkFromUrl(publicPath(link), [])).toEqual(link);
  });
});

describe('Play referrer', () => {
  it('brings the link through the installation', () => {
    expect(linkFromReferrer(playReferrer({ type: 'recipe', id: token }, 'recipe'))).toEqual({ type: 'recipe', id: token });
    expect(playReferrer({ type: 'join', code: token }, 'invitation')).toContain(joinPath(token));
    expect(playReferrer({ type: 'recipe', id: token }, 'recipe')).toContain(recipePath(token));
  });

  it('works without a link', () => {
    expect(linkFromReferrer(playReferrer(undefined, 'about'))).toBeUndefined();
    expect(linkFromReferrer('utm_source=google-play&utm_medium=organic')).toBeUndefined();
  });
});
