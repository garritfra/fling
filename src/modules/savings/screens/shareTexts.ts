import { fraction } from '../shares';
import type { SavingsView } from '../useSavings';

const SIGNS: Record<string, string> = {
  '1/2': '½',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/4': '¼',
  '3/4': '¾',
  '1/5': '⅕',
  '2/5': '⅖',
  '3/5': '⅗',
  '4/5': '⅘',
};

/** "⅓", or "57%" if there is no simple fraction. */
export function shareText(shares: Record<string, number>, personId: string, { percent }: SavingsView): string {
  const all = Object.values(shares).reduce((sum, parts) => sum + parts, 0);
  const found = fraction(shares[personId], all);
  return (found && SIGNS[found.join('/')]) ?? percent(Math.round((shares[personId] / all) * 100));
}

/** "⅓ Alex, ⅔ Kim" */
export function sharesText(shares: Record<string, number>, view: SavingsView): string {
  return Object.keys(shares)
    .map((id) => `${shareText(shares, id, view)} ${view.nameOf(id)}`)
    .join(', ');
}
