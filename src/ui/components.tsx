import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, spacing } from './theme';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.primaryText : colors.primary} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { color: primary ? colors.primaryText : variant === 'danger' ? colors.danger : colors.primary },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  onLongPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/** Ganzzahl mit Minus/Plus, z. B. Portionen. */
export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (value: number) => void; min?: number }) {
  const step = (delta: number) => onChange(Math.max(min, Math.round(value) + delta));
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityLabel="Weniger"
        hitSlop={8}
        disabled={value <= min}
        onPress={() => step(-1)}
        style={[styles.stepperButton, value <= min && { opacity: 0.4 }]}
      >
        <Text style={styles.stepperSign}>−</Text>
      </Pressable>
      <Text style={styles.stepperValue}>{value}</Text>
      <Pressable accessibilityLabel="Mehr" hitSlop={8} onPress={() => step(1)} style={styles.stepperButton}>
        <Text style={styles.stepperSign}>+</Text>
      </Pressable>
    </View>
  );
}

/**
 * Hält den Inhalt über der Tastatur. Die App zeichnet bis unter die Systemleisten (edge-to-edge),
 * deshalb verkleinert Android das Fenster nicht von selbst, wenn die Tastatur aufgeht.
 */
export function KeyboardAvoid({
  children,
  style,
  offset = 0,
}: {
  children: ReactNode;
  style?: ViewStyle;
  /** Höhe dessen, was über diesem Bereich liegt – bei Screens mit Stack-Header dessen Höhe (`useHeaderHeight`). */
  offset?: number;
}) {
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset} style={[styles.keyboardAvoid, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: 10,
    alignItems: 'center',
  },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonText: { fontSize: 16, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    fontSize: 16,
    color: colors.text,
  },
  section: { marginBottom: spacing.xl, gap: spacing.s },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  chip: {
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text },
  chipTextSelected: { color: colors.primaryText, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  stepperButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepperSign: { fontSize: 22, color: colors.primary, lineHeight: 26 },
  stepperValue: { fontSize: 20, fontWeight: '600', color: colors.text, minWidth: 32, textAlign: 'center' },
  keyboardAvoid: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.l },
});
