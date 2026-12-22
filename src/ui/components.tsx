import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { createStyles, spacing, useColors } from './theme';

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
  const colors = useColors();
  const styles = useStyles();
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

/** Das Feld hinter `Input`, z. B. um den Cursor hineinzusetzen. */
export type InputRef = ComponentRef<typeof TextInput>;

export function Input(props: TextInputProps & { ref?: Ref<InputRef> }) {
  const colors = useColors();
  const styles = useStyles();
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />;
}

/**
 * Textfeld für einen gespeicherten Wert, der ohne Speichern-Knopf geändert wird (z. B. ein Name).
 *
 * Übernommen wird, wenn das Feld den Cursor abgibt – aber auch, wenn die Tastatur zugeht oder das
 * Feld verschwindet. Beides passiert, ohne dass das Feld den Cursor abgibt: Wer nach dem Tippen
 * die Tastatur schließt oder gleich „Fertig“ bzw. „Zurück“ antippt, hätte sonst nichts geändert.
 *
 * `onCommit` bekommt den getrimmten Text. Liefert es `false` (nicht lesbar), steht wieder der
 * gespeicherte Wert im Feld. Leerer Text wird nur mit `allowEmpty` übernommen.
 */
export function CommitInput({
  value,
  onCommit,
  allowEmpty = false,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText' | 'onEndEditing'> & {
  value: string;
  onCommit: (text: string) => boolean | void;
  allowEmpty?: boolean;
  ref?: Ref<InputRef>;
}) {
  const [text, setText] = useState(value);
  // Ändert sich der gespeicherte Wert (auch von einem anderen Gerät), zeigt das Feld ihn.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(value);
  }

  const latest = useRef({ text, value, onCommit, allowEmpty });
  /** Zuletzt übernommener Text – bis der gespeicherte Wert nachzieht, wird er nicht noch einmal übernommen. */
  const committed = useRef<string | null>(null);
  useEffect(() => {
    if (latest.current.value !== value) committed.current = null;
    latest.current = { text, value, onCommit, allowEmpty };
  });

  /** Liefert `false`, wenn der Text nicht übernommen werden kann. */
  const commit = useCallback((): boolean => {
    const current = latest.current;
    const trimmed = current.text.trim();
    if (trimmed === current.value || trimmed === committed.current) return true;
    if (!trimmed && !current.allowEmpty) return false;
    if (current.onCommit(trimmed) === false) return false;
    committed.current = trimmed;
    return true;
  }, []);

  const commitOrReset = useCallback(() => {
    if (!commit()) setText(latest.current.value);
  }, [commit]);

  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidHide', commitOrReset);
    return () => {
      subscription.remove();
      commit();
    };
  }, [commit, commitOrReset]);

  return <Input {...props} value={text} onChangeText={setText} onEndEditing={commitOrReset} />;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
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
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/** Ganzzahl mit Minus/Plus, z. B. Portionen. */
export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (value: number) => void; min?: number }) {
  const styles = useStyles();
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
  const styles = useStyles();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset} style={[styles.keyboardAvoid, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.centered}>{children}</View>;
}

const useStyles = createStyles((colors) => ({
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
}));
