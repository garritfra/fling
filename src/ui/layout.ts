import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

/** From this window width on there is room for a sidebar next to the content. */
const WIDE = 900;
/** Lines and rows get hard to read when they are wider. */
const COLUMN = 720;
const SIDEBAR = 220;

/**
 * How the app uses a large browser window: a sidebar instead of the tab bar, the content as a column in the middle and
 * sheets as dialogs. Only the navigation (src/app) and `SheetFrame` need to know, the screens stay the same everywhere.
 */
export function useLayout() {
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= WIDE;
  const column = (available: number): ViewStyle => ({
    paddingHorizontal: wide ? Math.max(0, (available - COLUMN) / 2) : 0,
  });
  return { wide, column: column(width), columnBesideSidebar: column(width - SIDEBAR) };
}

export const sidebarStyle: ViewStyle = { width: SIDEBAR, minWidth: SIDEBAR };
