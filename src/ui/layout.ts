import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

/** From this window width on there is room for a sidebar next to the content. */
const WIDE = 900;
/** Lines and rows get hard to read when they are wider. */
const COLUMN = 720;
/** Two columns next to each other, e.g. ingredients and steps. */
const TWO_COLUMNS = 1040;
const SIDEBAR = 220;
/** From this window width on, there is also room for details next to a list. */
const SPLIT = 1200;

/**
 * How the app uses a large browser window: a sidebar instead of the tab bar, the content as a column in the middle and
 * sheets as dialogs. Only the navigation (src/app) and `SheetFrame` need to know, the screens stay the same everywhere.
 * `split`: a screen may use the whole width to show two things side by side, like the items do.
 */
export function useLayout() {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= WIDE;
  const column = (available: number, content = COLUMN): ViewStyle => ({
    paddingHorizontal: wide ? Math.max(0, (available - content) / 2) : 0,
  });
  return {
    wide,
    split: wide && width >= SPLIT,
    column: column(width),
    columnBesideSidebar: column(width - SIDEBAR),
    twoColumns: column(width, TWO_COLUMNS),
  };
}

export const sidebarStyle: ViewStyle = { width: SIDEBAR, minWidth: SIDEBAR };
