import { useState, type Ref } from 'react';
import { Platform, View, type TextInputProps } from 'react-native';
import { Input, type InputRef } from '../../../ui/components';
import { createStyles, spacing } from '../../../ui/theme';

/**
 * A field without a box of its own, for the surfaces of the recipe form: white means "write here". A bar on the left
 * shows which field has the focus.
 */
export function PlainInput({
  style,
  inset = 0,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & {
  ref?: Ref<InputRef>;
  /** Width of what is on the left of the field. The bar stays at the edge of the surface. */
  inset?: number;
}) {
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.frame}>
      <Input
        {...props}
        {...webEnter(props)}
        // The bar takes over from the browser's focus ring, see public/index.html.
        {...(Platform.OS === 'web' && { dataSet: { plain: true } })}
        style={[styles.input, style]}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
      />
      {focused && <View style={[styles.bar, { left: -inset }]} pointerEvents="none" />}
    </View>
  );
}

/**
 * In the browser, a multiline field with `submitBehavior="submit"` loses the focus on Enter, and with it what is typed
 * next. Handling the key here keeps the focus where it is, as on the phone.
 */
function webEnter({ submitBehavior, multiline, onSubmitEditing }: TextInputProps): TextInputProps | undefined {
  if (Platform.OS !== 'web' || !multiline || submitBehavior !== 'submit') return undefined;
  return {
    onKeyPress: (event) => {
      const { key, shiftKey, isComposing } = event.nativeEvent as unknown as KeyboardEvent;
      if (key !== 'Enter' || shiftKey || isComposing) return;
      event.preventDefault();
      onSubmitEditing?.(event as unknown as Parameters<NonNullable<typeof onSubmitEditing>>[0]);
    },
  };
}

const useStyles = createStyles((colors) => ({
  frame: { justifyContent: 'center', minHeight: 48 },
  input: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: 0,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    fontSize: 17,
    lineHeight: 24,
  },
  bar: { position: 'absolute', top: 8, bottom: 8, width: 3, borderRadius: 2, backgroundColor: colors.primary },
}));
