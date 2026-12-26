import { StyleSheet, useColorScheme } from 'react-native';

const lightColors = {
  background: '#FFF8E8',
  surface: '#FFFFFF',
  /** Background of the sheets that slide in from the bottom. */
  sheet: '#FFF8E8',
  text: '#2E2118',
  muted: '#75675A',
  border: '#EFE2C8',
  primary: '#9A4E15',
  primaryText: '#FFF8E8',
  danger: '#C0272D',
  /** Actions on an inverted surface (background in the text color). */
  onInverse: '#FFD66B',
};

export type Colors = typeof lightColors;

const darkColors: Colors = {
  background: '#1A120D',
  surface: '#2E231B',
  // Lighter than the background, so that a sheet stands out from the dimmed screen behind it.
  sheet: '#241A13',
  text: '#F8EFE2',
  muted: '#B8A796',
  border: '#47392D',
  // Lighter than in light mode, because it is also used for text and icons on dark surfaces.
  primary: '#FFD66B',
  primaryText: '#3A2008',
  danger: '#FF8F85',
  onInverse: '#9A4E15',
};

export const spacing = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };

/** Whether the system is set to dark mode. Updates while the app is running. */
export function useIsDark(): boolean {
  return useColorScheme() === 'dark';
}

/** The colors for the current system theme. */
export function useColors(): Colors {
  return useIsDark() ? darkColors : lightColors;
}

type Styles = Parameters<typeof StyleSheet.create>[0];

/** Like `StyleSheet.create`, but returns a hook that picks the styles for the current system theme. */
export function createStyles<T extends Styles>(factory: (colors: Colors) => T & Styles): () => Readonly<T> {
  const light = StyleSheet.create<T>(factory(lightColors));
  const dark = StyleSheet.create<T>(factory(darkColors));
  return () => (useIsDark() ? dark : light);
}
