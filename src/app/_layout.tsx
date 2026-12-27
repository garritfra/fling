import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useIngredients, useLabels, useLists } from '../catalog/api';
import { reportRenderError } from '../core/crashReporting';
import { EmulatorBadge } from '../core/EmulatorBadge';
import { LinkOpener } from '../core/LinkOpener';
import { NotificationSetup } from '../core/notifications';
import { CrashScreen } from '../core/screens/CrashScreen';
import { SessionProvider, usePeople, useSession } from '../core/session';
import { loadLanguage, useI18n } from '../i18n';
import { LegacyImportProvider } from '../legacy/LegacyImport';
import type { SessionStatus } from '../lib/session';
import { useRecipes } from '../modules/recipes/api';
import { useSavingsAccounts, useSavingsEntries, useSavingsGoals } from '../modules/savings/api';
import { useShoppingItems } from '../modules/shopping/api';
import { useLayout } from '../ui/layout';
import { MessageHost } from '../ui/messages';
import { useColors, useIsDark } from '../ui/theme';
import { UndoBar } from '../ui/UndoBar';
import { WidgetSync } from '../widget/WidgetSync';

// Opening a screen directly, e.g. by reloading it in the browser, puts the tabs below it to go back to.
export const unstable_settings = { anchor: '(tabs)' };

SplashScreen.preventAutoHideAsync();

/** Where the app starts, and where it goes from a screen that is not available in the current state. */
const startScreens: Record<Exclude<SessionStatus, 'loading'>, string> = {
  signedOut: 'sign-in',
  guest: '(tabs)',
  needsVerification: 'verify-email',
  needsPerson: 'who-am-i',
  ready: '(tabs)',
};

/**
 * When the app starts, loads what the tabs show as soon as the household is known. Otherwise, loading
 * would only begin once the navigator and the first screen have rendered.
 *
 * Not after signing in: the server does not know a household that was just created and would reject this.
 */
function Preload() {
  const { status, household } = useSession();
  /** The household the app started with, `undefined` while unknown. */
  const [startedWith, setStartedWith] = useState<string | null>();
  // Derived state: update while rendering instead of in an effect.
  if (startedWith === undefined && (household || status !== 'loading')) setStartedWith(household?.id ?? null);
  if (!household || household.id !== startedWith) return null;
  return (
    <>
      <HouseholdData householdId={household.id} />
      {household.activeModules.includes('savings') && <SavingsData householdId={household.id} />}
    </>
  );
}

function HouseholdData({ householdId }: { householdId: string }) {
  // First, because the app only opens once they are known.
  usePeople(householdId);
  useIngredients(householdId);
  useLabels(householdId);
  useLists(householdId);
  useShoppingItems(householdId);
  useRecipes(householdId);
  return null;
}

function SavingsData({ householdId }: { householdId: string }) {
  useSavingsAccounts(householdId);
  useSavingsGoals(householdId);
  useSavingsEntries(householdId);
  return null;
}

function RootNavigator() {
  const { status } = useSession();
  const { t } = useI18n();
  const isDark = useIsDark();
  const colors = useColors();
  const { column } = useLayout();
  const fullWidth = { backgroundColor: colors.background };

  // Colors of the headers and the tab bar.
  const navigationTheme = useMemo(() => {
    if (!isDark) return DefaultTheme;
    const { primary, background, surface, text, border } = colors;
    return { ...DarkTheme, colors: { ...DarkTheme.colors, primary, background, card: surface, text, border } };
  }, [isDark, colors]);

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hide();
  }, [status]);

  if (status === 'loading') return null;
  // Otherwise, the router would pick any available screen, also the privacy policy.
  const start = { name: startScreens[status] };

  return (
    <ThemeProvider value={navigationTheme}>
      <LegacyImportProvider>
        <Stack screenOptions={{ contentStyle: { ...fullWidth, ...column } }}>
          {/* Guests of a list get an account here. They need a way back. */}
          <Stack.Protected guard={status === 'signedOut' || status === 'guest'} redirectTo={start}>
            <Stack.Screen name="sign-in" options={{ headerShown: status === 'guest', title: t('nav.signIn') }} />
            <Stack.Screen name="register" options={{ title: t('register.title') }} />
          </Stack.Protected>
          <Stack.Protected guard={status === 'needsVerification'} redirectTo={start}>
            <Stack.Screen name="verify-email" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={status === 'needsPerson'} redirectTo={start}>
            <Stack.Screen name="who-am-i" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={status === 'ready' || status === 'guest'} redirectTo={start}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: fullWidth }} />
          </Stack.Protected>
          <Stack.Protected guard={status === 'ready'} redirectTo={start}>
            <Stack.Screen name="labels" options={{ title: t('nav.labels') }} />
            <Stack.Screen name="shops/index" options={{ title: t('nav.shops') }} />
            <Stack.Screen name="shops/[id]" options={{ title: t('nav.editShop') }} />
            <Stack.Screen name="recipe/[id]" options={{ title: t('nav.recipe') }} />
            <Stack.Screen name="recipe-draft/[id]" options={{ title: t('nav.reviewRecipe') }} />
            <Stack.Screen name="recipe-import" options={{ title: t('nav.importRecipes') }} />
            <Stack.Screen name="recipe-new" options={{ title: t('nav.newRecipe') }} />
            <Stack.Screen name="recipe-edit/[id]" options={{ title: t('nav.editRecipe') }} />
            <Stack.Screen name="recipe-shopping" options={{ title: t('nav.toShoppingList') }} />
            {/* In cook mode, swiping moves between steps instead of going back. */}
            <Stack.Screen name="cook/[id]" options={{ headerShown: false, gestureEnabled: false, contentStyle: fullWidth }} />
            <Stack.Screen name="savings-goal/[id]" options={{ title: t('nav.savingsGoal') }} />
            <Stack.Screen name="savings-account/[id]" options={{ title: t('nav.savingsAccount') }} />
            <Stack.Screen name="settings" options={{ title: t('nav.settings') }} />
            <Stack.Screen name="delete-account" options={{ title: t('account.delete') }} />
            <Stack.Screen name="shared-recipe/[id]" options={{ title: t('nav.sharedRecipe') }} />
            <Stack.Screen name="invitation/[code]" options={{ title: t('invite.sheetTitle') }} />
            <Stack.Screen name="join" options={{ title: t('nav.join'), presentation: 'modal' }} />
          </Stack.Protected>
          {/* For everyone: a name is enough to join a list. */}
          <Stack.Screen name="shared-list/[token]" options={{ headerShown: false }} />
          {/* For everyone, also without an account: Google Play links to it. */}
          <Stack.Screen name="privacy" options={{ title: t('privacy.title') }} />
        </Stack>
      </LegacyImportProvider>
      <UndoBar />
      <EmulatorBadge />
      <NotificationSetup />
      <LinkOpener />
      <WidgetSync />
      <MessageHost />
    </ThemeProvider>
  );
}

/** Expo Router shows this instead of the app after an error while rendering. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportRenderError(error);
    // The error may have happened before the first screen.
    SplashScreen.hide();
  }, [error]);
  return <CrashScreen error={error} onRetry={() => void retry()} />;
}

export default function RootLayout() {
  const [languageLoaded, setLanguageLoaded] = useState(false);

  // The session may create a household with starter labels, so the language must be known first.
  useEffect(() => {
    loadLanguage().finally(() => setLanguageLoaded(true));
  }, []);

  if (!languageLoaded) return null;

  return (
    // Gestures (dragging to sort labels) only work inside this view.
    <GestureHandlerRootView style={styles.root}>
      <SessionProvider>
        <StatusBar style="auto" />
        <Preload />
        <RootNavigator />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
