import type { Language } from '../../i18n/core';

/** Amounts are whole cents everywhere. Only this file knows how they are typed and shown. */

/** Far more than anyone saves, but still exact in cents. */
const MAX = 1e12;

function parseNumber(text: string): number {
  const digits = text.replace(/[€\s]/g, '');
  if (!/^\d[\d.,]*$/.test(digits)) return NaN;
  const separator = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'));
  // Three digits after it: "3.000" are thousands, in both languages.
  const decimal = separator >= 0 && digits.length - separator - 1 !== 3;
  const whole = (decimal ? digits.slice(0, separator) : digits).replace(/[.,]/g, '');
  return Math.round(Number(decimal ? `${whole}.${digits.slice(separator + 1)}` : whole) * 100);
}

/** Reads "1.050,50", "1,050.50" and small calculations such as "5414+1050". `NaN` if it is not an amount. */
export function parseAmount(text: string): number {
  const parts = text
    .replace(/[−–]/g, '-')
    .split(/(?=[+-])/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return NaN;
  const sum = parts.reduce(
    (total, part) => total + (part.startsWith('-') ? -parseNumber(part.slice(1)) : parseNumber(part.replace(/^\+/, ''))),
    0,
  );
  // `|| 0`: no negative zero.
  return Math.abs(sum) <= MAX ? sum || 0 : NaN;
}

/** Like `parseAmount`, but an empty field is 0. */
export function parseCell(text: string): number {
  return text.trim() ? parseAmount(text) : 0;
}

/** For a field: "1234.50" in English, "1234,50" in German. */
export function amountText(cents: number, language: Language): string {
  const text = (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
  return language === 'de' ? text.replace('.', ',') : text;
}

const formats = new Map<string, Intl.NumberFormat>();

function format(language: Language, digits: 0 | 2): Intl.NumberFormat {
  const key = `${language}${digits}`;
  let found = formats.get(key);
  if (!found) {
    found = new Intl.NumberFormat(language === 'de' ? 'de-DE' : 'en-GB', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formats.set(key, found);
  }
  return found;
}

/** With cents only if there are any. */
export function formatMoney(cents: number, language: Language): string {
  return format(language, cents % 100 === 0 ? 0 : 2)
    .format(cents / 100)
    .replace('-', '−');
}

/** For an overview, where cents would only be noise. */
export function formatWhole(cents: number, language: Language): string {
  return formatMoney(Math.round(cents / 100) * 100 || 0, language);
}

/** With a plus if it is more. */
export function formatChange(cents: number, language: Language): string {
  return `${cents > 0 ? '+' : ''}${formatMoney(cents, language)}`;
}
