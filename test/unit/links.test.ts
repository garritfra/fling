import { describe, expect, it } from 'vitest';
import { isLinkToken, joinPath, linkFromReferrer, linkFromUrl, playReferrer, recipePath, screenPath, tokenFromUuid } from '../../src/lib/links';

const token = 'a1b2c3d4e5f6g7h8i9j0k1l2m';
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
      'soup',
    ]) {
      expect(linkFromUrl(url, hosts), url).toBeUndefined();
    }
  });

  it('reads the screen of a link again', () => {
    const link = { type: 'join', code: token } as const;
    expect(linkFromUrl(screenPath(link), [])).toEqual(link);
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
