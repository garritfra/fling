import Ionicons from '@expo/vector-icons/Ionicons';
import { createContext, useContext, useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n';
import { Button, Input, KeyboardAvoid } from './components';
import { confirmDiscard } from './confirm';
import { useLayout } from './layout';
import { createStyles, spacing, useColors } from './theme';
import { UndoBar } from './UndoBar';

/** Lets the title of the page name the sheet for screen readers in the browser. */
const TitleId = createContext<string | undefined>(undefined);

/**
 * What all sheets have in common: they slide in from the bottom, or appear in the middle of a large browser window.
 * Tapping outside closes them. So does Android's back button (Escape in the browser), unless there is a step to go
 * back to. Only needed directly for sheets with several steps, see `SheetPage`.
 */
export function SheetFrame({
  onBack,
  onClose,
  children,
}: {
  /** The sheet shows a further step: leads to the one before. */
  onBack?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  const { wide } = useLayout();
  const titleId = useId();
  return (
    <Modal
      visible
      transparent
      animationType={wide ? 'fade' : 'slide'}
      onRequestClose={onBack ?? onClose}
      {...(Platform.OS === 'web' && { 'aria-labelledby': titleId })}
    >
      <KeyboardAvoid style={wide ? styles.dialogBackdrop : styles.backdrop}>
        <Pressable
          style={wide ? styles.dialogOutside : styles.outside}
          accessible={false}
          focusable={false}
          importantForAccessibility="no"
          onPress={onClose}
        />
        <View style={wide ? styles.dialog : styles.sheet}>
          <TitleId.Provider value={titleId}>{children}</TitleId.Provider>
        </View>
      </KeyboardAvoid>
    </Modal>
  );
}

interface SheetPageProps {
  title: string;
  subtitle?: string;
  /** The sheet shows a further step: a back button, also Android's, returns to the one before. */
  onBack?: () => void;
  onClose: () => void;
  /** Next to the close button, e.g. a `MoreButton`. */
  action?: ReactNode;
  /** Stays in place below the scrolling content. */
  footer?: ReactNode;
  /** Something is being saved: the sheet cannot be closed. */
  busy?: boolean;
  children: ReactNode;
}

/**
 * A sheet with a title. The cross, tapping outside and Android's back button all close it the same way.
 * `unsaved`: closing it would lose input, so all of them ask first.
 */
export function Sheet({ unsaved = false, onBack, onClose, ...page }: SheetPageProps & { unsaved?: boolean }) {
  const guarded = (leave: () => void) => () => {
    if (page.busy) return;
    if (unsaved) confirmDiscard(leave);
    else leave();
  };
  const ways = { onBack: onBack && guarded(onBack), onClose: guarded(onClose) };
  return (
    <SheetFrame {...ways}>
      <SheetPage {...page} {...ways} />
    </SheetFrame>
  );
}

/**
 * What is inside a `Sheet`. For sheets with several steps: they keep one `SheetFrame` and only change the page, so
 * that the sheet does not slide in again. `docked` is for a page that is part of the screen instead of a sheet.
 */
export function SheetPage({
  title,
  subtitle,
  onBack,
  onClose,
  action,
  footer,
  busy,
  docked,
  children,
}: SheetPageProps & { docked?: boolean }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const titleId = useContext(TitleId);
  const leave = { disabled: busy, style: [styles.close, busy && styles.faded] };
  return (
    <>
      <View style={[styles.header, onBack && styles.withBack]}>
        {onBack && (
          <Pressable {...leave} accessibilityRole="button" accessibilityLabel={t('common.back')} onPress={onBack}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
        )}
        <View style={styles.titles}>
          <Text nativeID={titleId} style={styles.title} accessibilityRole="header" numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action}
        <Pressable {...leave} accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose}>
          <Ionicons name="close" size={24} color={colors.muted} />
        </Pressable>
      </View>
      <ScrollView
        style={docked ? styles.dockedScroll : styles.scroll}
        contentContainerStyle={[styles.content, !footer && { paddingBottom: spacing.l + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {!docked && <UndoBar inline />}
      {footer && <View style={[styles.footer, { paddingBottom: spacing.l + insets.bottom }]}>{footer}</View>}
    </>
  );
}

/** iOS cannot show the next sheet or question while one is still closing. */
export function afterClosing(next: () => void): void {
  if (Platform.OS === 'ios') setTimeout(next, 400);
  else next();
}

export interface MenuAction {
  title: string;
  /** What the action entails, if the title does not say it. */
  detail?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  /** Last and set apart from the others. */
  danger?: boolean;
  /** The action leads to a further step. */
  chevron?: boolean;
  disabled?: boolean;
  /** The action replaces the menu with its own next step, so the menu must not report that it closed. */
  staysOpen?: boolean;
  onPress: () => void;
}

interface MenuProps {
  title: string;
  actions: MenuAction[];
  onClose: () => void;
}

/** The actions for one thing. Opened by a visible button (`MoreButton`); a long press may be a shortcut to it. */
export function MenuSheet(props: MenuProps) {
  return (
    <SheetFrame onClose={props.onClose}>
      <MenuPage {...props} />
    </SheetFrame>
  );
}

/** What is inside a `MenuSheet`, for a menu whose actions are steps of the same sheet. */
export function MenuPage({ title, actions, onClose }: MenuProps) {
  return (
    <SheetPage title={title} onClose={onClose}>
      <ActionRows
        actions={actions}
        onPress={(action) => {
          if (action.staysOpen) {
            action.onPress();
            return;
          }
          onClose();
          afterClosing(action.onPress);
        }}
      />
    </SheetPage>
  );
}

/**
 * Actions as rows, the dangerous ones last and set apart. For a sheet that shows them below other content.
 * `onPress` replaces what a tap does, e.g. to close the sheet first.
 */
export function ActionRows({ actions, onPress }: { actions: MenuAction[]; onPress?: (action: MenuAction) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const ordered = [...actions.filter((a) => !a.danger), ...actions.filter((a) => a.danger)];
  return (
    <>
      {ordered.map((action, index) => {
        const color = action.danger ? colors.danger : colors.text;
        const apart = action.danger && index > 0 && !ordered[index - 1].danger;
        return (
          <Pressable
            key={action.title}
            accessibilityRole="button"
            accessibilityState={{ disabled: action.disabled }}
            disabled={action.disabled}
            style={({ pressed }) => [styles.action, apart && styles.apart, (pressed || action.disabled) && styles.faded]}
            onPress={() => (onPress ? onPress(action) : action.onPress())}
          >
            <Ionicons name={action.icon} size={22} color={color} />
            <View style={styles.actionText}>
              <Text style={[styles.actionTitle, { color }]}>{action.title}</Text>
              {action.detail && <Text style={styles.detail}>{action.detail}</Text>}
            </View>
            {action.chevron && <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
          </Pressable>
        );
      })}
    </>
  );
}

/** Opens a `MenuSheet`. */
export function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable style={styles.more} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />
    </Pressable>
  );
}

interface NameProps {
  title: string;
  value: string;
  /** See `SheetPage`. */
  docked?: boolean;
  onSave: (name: string) => void;
  onBack?: () => void;
  onClose: () => void;
}

/** Asks for a new name. */
export function NameSheet(props: NameProps) {
  return (
    <SheetFrame onBack={props.onBack} onClose={props.onClose}>
      <NamePage {...props} />
    </SheetFrame>
  );
}

/** What is inside a `NameSheet`, as a step of another sheet. */
export function NamePage({ title, value, docked, onSave, onBack, onClose }: NameProps) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  const name = text.trim();
  function save() {
    if (!name) return;
    onClose();
    // Saving may ask a question.
    if (name !== value) afterClosing(() => onSave(name));
  }
  return (
    <SheetPage
      title={title}
      docked={docked}
      onBack={onBack}
      onClose={onClose}
      footer={<Button title={t('common.save')} disabled={!name} onPress={save} />}
    >
      <Input
        value={text}
        onChangeText={setText}
        autoFocus
        selectTextOnFocus
        placeholder={t('common.name')}
        accessibilityLabel={t('common.name')}
        returnKeyType="done"
        onSubmitEditing={save}
      />
    </SheetPage>
  );
}

const useStyles = createStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  outside: { flex: 1, minHeight: '10%' },
  dialogBackdrop: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)' },
  dialogOutside: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  dialog: { width: '100%', maxWidth: 520, maxHeight: '85%', borderRadius: 16, overflow: 'hidden', backgroundColor: colors.sheet },
  sheet: { flexShrink: 1, backgroundColor: colors.sheet, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.xl, paddingRight: spacing.s, paddingTop: spacing.s },
  withBack: { paddingLeft: spacing.s },
  titles: { flex: 1, paddingVertical: spacing.xs },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 14, color: colors.muted, marginTop: 2 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  dockedScroll: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.s, paddingBottom: spacing.l },
  footer: {
    gap: spacing.s,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: spacing.l, minHeight: 52, paddingVertical: spacing.s },
  apart: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.s, paddingTop: spacing.m },
  faded: { opacity: 0.5 },
  actionText: { flex: 1 },
  actionTitle: { fontSize: 17 },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  more: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
}));
