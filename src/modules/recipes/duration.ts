/**
 * Total time of a recipe. It is stored as in schema.org, as an ISO 8601 duration (`totalTime`,
 * e.g. "PT1H15M"); input and calculations use minutes.
 */

/** "PT1H15M" -> 75. Unreadable input and 0 return `undefined`. */
export function parseDuration(iso: string | undefined): number | undefined {
  const match = iso?.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:\d+(?:[.,]\d+)?S)?)?$/i);
  if (!match) return undefined;
  const [days, hours, minutes] = match.slice(1).map((part) => (part ? Number(part.replace(',', '.')) : 0));
  const total = Math.round(days * 24 * 60 + hours * 60 + minutes);
  return total > 0 ? total : undefined;
}

/** 75 -> "PT1H15M" */
export function toIsoDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `PT${hours > 0 ? `${hours}H` : ''}${rest > 0 || hours === 0 ? `${rest}M` : ''}`;
}

/** 75 -> "1 h 15 min" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : '', rest > 0 || hours === 0 ? `${rest} min` : ''].filter(Boolean).join(' ');
}

/** Input in the form: minutes ("75") or hours and minutes ("1:15", "1 h 15"). Unreadable means "not specified". */
export function minutesFromText(text: string): number | undefined {
  const match = text.trim().match(/^(?:(\d*)\s*[:h\s]\s*)?(\d*)$/i);
  const value = match ? Number(match[1] ?? 0) * 60 + Number(match[2]) : 0;
  return value > 0 ? value : undefined;
}
