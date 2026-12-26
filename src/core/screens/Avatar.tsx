import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { createStyles } from '../../ui/theme';

/** The first letter of a name in a circle, or an icon where there is no name. */
export function Avatar({ name, children }: { name?: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.avatar}>
      {name === undefined ? children : <Text style={styles.text}>{[...name.trim()][0]?.toUpperCase()}</Text>}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  text: { fontSize: 16, fontWeight: '600', color: colors.primary },
}));
