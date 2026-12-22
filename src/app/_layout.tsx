import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SessionProvider, useSession } from '../core/session';
import { colors } from '../ui/theme';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { status } = useSession();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hide();
  }, [status]);

  if (status === 'loading') return null;

  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'needsPerson'}>
        <Stack.Screen name="who-am-i" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="labels" options={{ title: 'Labels' }} />
        <Stack.Screen name="lists" options={{ title: 'Listen' }} />
        <Stack.Screen name="list/[id]" options={{ title: 'Liste bearbeiten' }} />
        <Stack.Screen name="recipe/[id]" options={{ title: 'Rezept' }} />
        <Stack.Screen name="recipe-draft/[id]" options={{ title: 'Rezept prüfen' }} />
        <Stack.Screen name="recipe-new" options={{ title: 'Neues Rezept' }} />
        <Stack.Screen name="recipe-edit/[id]" options={{ title: 'Rezept bearbeiten' }} />
        <Stack.Screen name="recipe-shopping" options={{ title: 'Auf die Einkaufsliste' }} />
        {/* Wischen gehört im Kochmodus den Schritten, nicht der Zurück-Geste. */}
        <Stack.Screen name="cook/[id]" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="join" options={{ title: 'Haushalt beitreten', presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    // Gesten (Ziehen beim Sortieren der Labels) funktionieren nur innerhalb dieser View.
    <GestureHandlerRootView style={styles.root}>
      <SessionProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
