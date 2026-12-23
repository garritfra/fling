import { useEffect, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Modal, Pressable, Text, View, type AlertButton } from 'react-native';
import { createStyles, spacing } from './theme';

/** react-native-web has neither dialogs (`Alert.alert` does nothing) nor toasts, so `MessageHost` draws them. */

interface Dialog {
  title: string;
  text?: string;
  buttons: AlertButton[];
}

interface Messages {
  /** The first one is shown, the others wait. */
  dialogs: Dialog[];
  toast?: { message: string };
}

const TOAST_MS = 4_000;

let messages: Messages = { dialogs: [] };
const listeners = new Set<() => void>();

function update(changes: Partial<Messages>): void {
  messages = { ...messages, ...changes };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const Alert = {
  alert(title: string, text?: string, buttons?: AlertButton[]): void {
    const dialog = { title, text, buttons: buttons?.length ? buttons : [{ text: 'OK' }] };
    update({ dialogs: [...messages.dialogs, dialog] });
  },
};

export function showToast(message: string): void {
  update({ toast: { message } });
}

/** Shows what `Alert.alert` and `showToast` ask for. Rendered once, above all screens. */
export function MessageHost() {
  const { dialogs, toast } = useSyncExternalStore(subscribe, () => messages);
  const styles = useStyles();
  const dialog = dialogs.at(0);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => update({ toast: undefined }), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  function answer(button: AlertButton | undefined) {
    update({ dialogs: messages.dialogs.slice(1) });
    button?.onPress?.();
  }

  /** Escape and clicking outside. Without a way to cancel, the question has to be answered. */
  function dismiss() {
    if (!dialog) return;
    const cancel = dialog.buttons.find((button) => button.style === 'cancel');
    if (cancel || dialog.buttons.length === 1) answer(cancel ?? dialog.buttons[0]);
  }

  return (
    <>
      {dialog && (
        <Modal visible transparent onRequestClose={dismiss}>
          <View style={styles.backdrop}>
            <Pressable style={styles.outside} accessible={false} focusable={false} onPress={dismiss} />
            <View style={styles.dialog} role="alertdialog" aria-label={dialog.title}>
              <Text style={styles.title}>{dialog.title}</Text>
              {dialog.text && <Text style={styles.text}>{dialog.text}</Text>}
              <View style={styles.buttons}>
                {dialog.buttons.map((button) => (
                  <Pressable
                    key={button.text}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.button, pressed && styles.pressed]}
                    onPress={() => answer(button)}
                  >
                    <Text style={[styles.buttonText, button.style === 'destructive' && styles.destructive]}>{button.text}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      )}
      {toast &&
        // Outside of the app, so that it is also visible above an open sheet.
        createPortal(
          <div style={toastArea}>
            <View style={styles.toast} role="status">
              <Text style={styles.toastText}>{toast.message}</Text>
            </View>
          </div>,
          document.body,
        )}
    </>
  );
}

const toastArea: CSSProperties = {
  position: 'fixed',
  left: spacing.l,
  right: spacing.l,
  bottom: 88,
  zIndex: 10_000,
  display: 'flex',
  justifyContent: 'center',
  pointerEvents: 'none',
};

const useStyles = createStyles((colors) => ({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: 'rgba(0,0,0,0.4)' },
  outside: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  dialog: { width: '100%', maxWidth: 400, padding: spacing.xl, gap: spacing.m, borderRadius: 16, backgroundColor: colors.sheet },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  text: { fontSize: 16, lineHeight: 22, color: colors.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.s, marginRight: -spacing.m },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.m },
  buttonText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  destructive: { color: colors.danger },
  pressed: { opacity: 0.6 },
  toast: { paddingHorizontal: spacing.l, paddingVertical: spacing.m, borderRadius: 24, backgroundColor: colors.text },
  toastText: { fontSize: 15, color: colors.background },
}));
