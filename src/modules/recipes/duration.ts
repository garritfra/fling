/**
 * Gesamtzeit eines Rezepts. Gespeichert wird sie wie in schema.org als ISO-8601-Dauer (`totalTime`,
 * z. B. "PT1H15M"); getippt und gerechnet wird in Minuten.
 */

/** "PT1H15M" -> 75. Unlesbares und 0 liefern `undefined`. */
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

/** Eingabe im Formular: ganze Minuten. Leer oder unlesbar heißt "keine Angabe". */
export function minutesFromText(text: string): number | undefined {
  const value = /^\d+$/.test(text.trim()) ? Number(text.trim()) : 0;
  return value > 0 ? value : undefined;
}
