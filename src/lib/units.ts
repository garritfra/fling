import { units, type Unit } from '../../schema';
import { currentLanguage, translators, type Language } from '../i18n/core';

/**
 * Converts only within a dimension: mass (g <-> kg), volume (ml <-> l).
 * Amounts are always stored in the base unit (g, ml). All other units are never converted.
 */
export function toBaseUnit(amount: number, unit: Unit): { amount: number; unit: Unit } {
  switch (unit) {
    case 'kg':
      return { amount: amount * 1000, unit: 'g' };
    case 'l':
      return { amount: amount * 1000, unit: 'ml' };
    default:
      return { amount, unit };
  }
}

/** Order in which partial sums are shown. */
export function unitSortIndex(unit: Unit): number {
  return units.indexOf(unit);
}

/** 1.5 -> "1.5" in English, "1,5" in German */
export function formatNumber(n: number, language: Language = currentLanguage()): string {
  const rounded = String(Math.round(n * 100) / 100);
  return language === 'de' ? rounded.replace('.', ',') : rounded;
}

/** The unit as shown to the user. The unit ids themselves are part of the stored data. */
export function unitLabel(unit: Unit, count: number, language: Language = currentLanguage()): string {
  switch (unit) {
    case 'g':
    case 'kg':
    case 'ml':
    case 'l':
      return unit;
    default:
      return translators[language](`unit.${unit}`, { count });
  }
}

/** Sensibly rounded: 1500 g -> "1.5 kg", 250 ml -> "250 ml", 2 dose -> "2 cans". */
export function formatAmount(amount: number, unit: Unit, language: Language = currentLanguage()): string {
  let value = amount;
  let displayUnit: Unit = unit;
  if (unit === 'g' && amount >= 1000) {
    value = amount / 1000;
    displayUnit = 'kg';
  } else if (unit === 'ml' && amount >= 1000) {
    value = amount / 1000;
    displayUnit = 'l';
  } else if (unit === 'g' || unit === 'ml') {
    value = amount >= 10 ? Math.round(amount) : amount;
  }
  return `${formatNumber(value, language)} ${unitLabel(displayUnit, value, language)}`;
}
