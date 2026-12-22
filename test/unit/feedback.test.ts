import { describe, expect, it } from 'vitest';
import { feedbackBody, feedbackUrl } from '../../src/lib/feedback';

const info = { version: '1.0.0', variant: 'production', device: 'Google Pixel 7', system: 'Android 16' };

describe('Feedback as a GitHub issue', () => {
  it('prefills the issue with details about the app and device', () => {
    expect(feedbackBody(info).split('\n').slice(-3)).toEqual([
      '---',
      'App: Fling 1.0.0 (production), embedded build',
      'Device: Google Pixel 7, Android 16',
    ]);
    expect(
      feedbackBody({ ...info, updateId: '1a2b3c4d-5e6f-7a8b', updateCreatedAt: new Date('2026-12-22T10:00:00Z') }),
    ).toContain('App: Fling 1.0.0 (production), Update 1a2b3c4d from 2026-12-22\n');
  });

  it('builds an address from which GitHub reads the text again', () => {
    const url = new URL(feedbackUrl(info));
    expect(url.origin + url.pathname).toBe('https://github.com/garritfra/fling/issues/new');
    expect(url.searchParams.get('labels')).toBe('feedback');
    expect(url.searchParams.get('body')).toBe(feedbackBody(info));
  });
});
