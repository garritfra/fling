import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { languages, translators } from '../../src/i18n/core';
import { parseMarkdown, partWithTitle } from '../../src/lib/markdown';

describe('Markdown', () => {
  it('reads titles, headings, paragraphs and lists', () => {
    expect(parseMarkdown('<!-- note -->\n# Title\nText\nin two lines\n\n## Heading\n- one\n  more\n- two\n\nEnd')).toEqual([
      { type: 'title', spans: [{ text: 'Title' }] },
      { type: 'paragraph', spans: [{ text: 'Text in two lines' }] },
      { type: 'heading', spans: [{ text: 'Heading' }] },
      { type: 'item', spans: [{ text: 'one more' }] },
      { type: 'item', spans: [{ text: 'two' }] },
      { type: 'paragraph', spans: [{ text: 'End' }] },
    ]);
  });

  it('reads bold text and links', () => {
    expect(parseMarkdown('**A:** see [here](https://example.com/a).')[0].spans).toEqual([
      { text: 'A:', bold: true },
      { text: ' see ' },
      { text: 'here', url: 'https://example.com/a' },
      { text: '.' },
    ]);
  });
});

describe('PRIVACY.md', () => {
  const blocks = parseMarkdown(readFileSync('PRIVACY.md', 'utf8'));
  const parts = languages.map((language) => partWithTitle(blocks, translators[language]('privacy.title')));

  it('has one part per language, which the app finds by its title', () => {
    expect(blocks.filter(({ type }) => type === 'title')).toHaveLength(languages.length);
    for (const part of parts) expect(part.length).toBeGreaterThan(0);
  });

  it('has the same structure in every language', () => {
    const structure = (part: (typeof parts)[number]) =>
      part.map(({ type, spans }) => [type, spans.map(({ bold, url }) => (bold ? 'bold' : (url?.replace('?hl=de', '') ?? 'text')))]);
    for (const part of parts) expect(structure(part)).toEqual(structure(parts[0]));
  });

  it('only uses Markdown the app can show', () => {
    const text = blocks.flatMap(({ spans }) => spans.map((span) => span.text)).join('\n');
    expect(text).not.toMatch(/[*`#|<>[\]]|^\d+\. /m);
  });
});
