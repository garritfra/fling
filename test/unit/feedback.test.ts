import { describe, expect, it } from 'vitest';
import { feedbackMessage } from '../../functions/src/feedback';
import { Feedback } from '../../schema';
import { feedbackBody, feedbackRecord, feedbackUrl, MAX_FEEDBACK_LENGTH } from '../../src/lib/feedback';

const info = { version: '1.0.0', variant: 'production', device: 'Google Pixel 7', system: 'Android 16' };

describe('Feedback as a GitHub issue', () => {
  it('prefills the issue with details about the app and device', () => {
    expect(feedbackBody(info).split('\n').slice(-3)).toEqual([
      '---',
      'App: Pudding 1.0.0 (production), embedded build',
      'Device: Google Pixel 7, Android 16',
    ]);
    expect(
      feedbackBody({ ...info, updateId: '1a2b3c4d-5e6f-7a8b', updateCreatedAt: new Date('2026-12-22T10:00:00Z') }),
    ).toContain('App: Pudding 1.0.0 (production), Update 1a2b3c4d from 2026-12-22\n');
  });

  it('builds an address from which GitHub reads the text again', () => {
    const url = new URL(feedbackUrl(info));
    expect(url.origin + url.pathname).toBe('https://github.com/garritfra/pudding/issues/new');
    // GitHub answers 404 to users who may not set labels.
    expect(url.searchParams.has('labels')).toBe(false);
    expect(url.searchParams.get('body')).toBe(feedbackBody(info));
  });
});

describe('Stored feedback', () => {
  const app = 'Pudding 1.0.0 (production), embedded build';
  const device = 'Google Pixel 7, Android 16';

  it('is anonymous unless the user allows a reply', () => {
    expect(feedbackRecord({ type: 'message', text: ' Sort recipes \n' }, info)).toEqual({
      type: 'message',
      text: 'Sort recipes',
      app,
      device,
    });
    const replyTo = { uid: 'lia', email: 'lia@example.com' };
    expect(feedbackRecord({ type: 'message', text: 'Hi' }, info, replyTo)).toMatchObject(replyTo);
  });

  it('includes the error after a crash, if it has a message', () => {
    expect(feedbackRecord({ type: 'crash', text: 'Opened a recipe', error: 'x is undefined' }, info)).toEqual({
      type: 'crash',
      text: 'Opened a recipe',
      error: 'x is undefined',
      app,
      device,
    });
    expect(feedbackRecord({ type: 'crash', text: 'Opened a recipe', error: '' }, info)).not.toHaveProperty('error');
  });

  it('reports a recipe page without the device', () => {
    expect(feedbackRecord({ type: 'import', url: 'https://example.com/soup', error: 'No recipe' }, info)).toEqual({
      type: 'import',
      url: 'https://example.com/soup',
      error: 'No recipe',
      app,
    });
  });

  it('stays within the limits of the security rules and matches the schema', () => {
    const long = 'x'.repeat(10_000);
    const record = feedbackRecord({ type: 'crash', text: long, error: long }, { ...info, system: long });
    expect(record.text).toHaveLength(MAX_FEEDBACK_LENGTH);
    expect(record.error).toHaveLength(500);
    expect(record.device).toHaveLength(500);
    expect(feedbackRecord({ type: 'import', url: long, error: long }, info).url).toHaveLength(2000);
    expect(Feedback.safeParse({ ...record, createdAt: { toMillis: () => 0 } }).success).toBe(true);
  });
});

describe('Notification for the maintainers', () => {
  it('shows what was written, or the page', () => {
    expect(feedbackMessage({ type: 'message', text: 'Sort recipes' }, 'en')).toEqual({ title: 'New feedback', body: 'Sort recipes' });
    expect(feedbackMessage({ type: 'import', url: 'https://example.com/soup' }, 'de')).toEqual({
      title: 'Rezeptseite nicht unterstützt',
      body: 'https://example.com/soup',
    });
  });

  it('shortens long text', () => {
    const { body } = feedbackMessage({ type: 'crash', text: 'x'.repeat(5000) }, 'en');
    expect(body).toHaveLength(500);
    expect(body.endsWith('…')).toBe(true);
  });
});
