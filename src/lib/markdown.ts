/** The small part of Markdown that PRIVACY.md uses, so that the app can show the file as it is. */

export interface Span {
  text: string;
  bold?: boolean;
  url?: string;
}

export interface Block {
  type: 'title' | 'heading' | 'paragraph' | 'item';
  spans: Span[];
}

const BLOCK_START = /^(# |## |- )/;
const blockTypes: Record<string, Block['type']> = { '# ': 'title', '## ': 'heading', '- ': 'item' };

/** `**bold**` and `[text](address)`. */
const SPAN = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

function parseSpans(text: string): Span[] {
  const spans: Span[] = [];
  let end = 0;
  for (const match of text.matchAll(SPAN)) {
    if (match.index > end) spans.push({ text: text.slice(end, match.index) });
    const [whole, bold, label, url] = match;
    spans.push(bold !== undefined ? { text: bold, bold: true } : { text: label, url });
    end = match.index + whole.length;
  }
  if (end < text.length) spans.push({ text: text.slice(end) });
  return spans;
}

export function parseMarkdown(source: string): Block[] {
  const blocks: { type: Block['type']; text: string }[] = [];
  let open = false;
  for (const line of source.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const text = line.trim();
    const start = text.match(BLOCK_START)?.[1];
    if (!text) open = false;
    else if (start) blocks.push({ type: blockTypes[start], text: text.slice(start.length).trim() });
    // A line without a marker continues the block above it.
    else if (open) blocks[blocks.length - 1].text += ` ${text}`;
    else blocks.push({ type: 'paragraph', text });
    if (text) open = !start?.startsWith('#');
  }
  return blocks.map(({ type, text }) => ({ type, spans: parseSpans(text) }));
}

/** What follows the title, up to the next one. Empty if there is no such title. */
export function partWithTitle(blocks: Block[], title: string): Block[] {
  const start = blocks.findIndex(({ type, spans }) => type === 'title' && spans[0]?.text === title);
  if (start < 0) return [];
  const end = blocks.findIndex(({ type }, index) => index > start && type === 'title');
  return blocks.slice(start + 1, end < 0 ? undefined : end);
}
