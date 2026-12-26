import { StyleSheet, useColorScheme } from 'react-native';

const lightColors = {
  background: '#F7F7F5',
  surface: '#FFFFFF',
  /** Background of the sheets that slide in from the bottom. */
  sheet: '#F7F7F5',
  text: '#1C1C1E',
  muted: '#6E6E73',
  border: '#E3E3E0',
  primary: '#2F7D4F',
  primaryText: '#FFFFFF',
  /** A light shade of the primary color, behind what is not settled yet, e.g. a suggestion. */
  tint: '#E4F0E8',
  danger: '#C0392B',
  /** Actions on an inverted surface (background in the text color). */
  onInverse: '#6CC68E',
};

export type Colors = typeof lightColors;

const darkColors: Colors = {
  background: '#121212',
  surface: '#262628',
  // Lighter than the background, so that a sheet stands out from the dimmed screen behind it.
  sheet: '#1A1A1B',
  text: '#F2F2F0',
  muted: '#A1A1A6',
  border: '#3A3A3C',
  // Lighter than in light mode, because it is also used for text and icons on dark surfaces.
  primary: '#6CC68E',
  primaryText: '#0D2417',
  tint: '#1C3326',
  danger: '#FF8578',
  onInverse: '#2F7D4F',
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
