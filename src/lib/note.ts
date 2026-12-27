/** On one line, for where a note has no place of its own. The input of the shopping list can read it again. */
export function withNote(text: string, note: string | undefined): string {
  const inner = note?.replace(/[()]/g, '').trim();
  return inner ? `${text} (${inner})` : text;
}
