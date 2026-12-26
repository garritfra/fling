import { Stack } from 'expo-router';
import { useColors } from '../../../ui/theme';

// A list that is opened by its address has the shopping list below it to go back to.
export const unstable_settings = { anchor: 'index' };

/** The shopping list and, above it, one of the other lists. */
export default function ListsLayout() {
  const colors = useColors();
  return (
    <Stack
      screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.background } }}
    />
  );
}
