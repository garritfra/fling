import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { version } from './package.json';
import hosts from './firebase/webHosts.json';

// Two Firebase projects: `development` (tests, emulator) and `production` (the real list).
// The variant is set via APP_VARIANT (eas.json sets it per build profile).
const variant = process.env.APP_VARIANT === 'production' ? 'production' : 'development';
const isProd = variant === 'production';

// Google Play accepts each number only once: increase it before every upload.
const versionCode = 31;

const googleServicesFile = `./firebase/${isProd ? 'prod' : 'dev'}/google-services.json`;

/** What the app itself needs from google-services.json. The native Firebase SDK reads the file on its own. */
function readGoogleServices(file: string) {
  const fullPath = path.resolve(__dirname, file);
  if (!fs.existsSync(fullPath)) return {};
  const json = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const client = json.client?.[0];
  const oauthClients: { client_id: string; client_type: number }[] = client?.oauth_client ?? [];
  const projectId: string = json.project_info.project_id;
  return {
    /** Web client ID (OAuth client_type 3), required for Google Sign-In + Firebase Auth on Android. */
    googleWebClientId: oauthClients.find((c) => c.client_type === 3)?.client_id,
    /** For the Firebase JS SDK in the browser. None of it is secret. */
    firebase: {
      apiKey: client?.api_key?.[0]?.current_key as string | undefined,
      projectId,
      authDomain: `${projectId}.firebaseapp.com`,
    },
  };
}

const easProjectId = process.env.EAS_PROJECT_ID;

/** Shared recipes and invitations open the app right away. The other addresses stay with the browser. */
function appLinks(projectId: string | undefined) {
  const own = (projectId && (hosts as Record<string, string[]>)[projectId]) || [];
  return own.flatMap((host) => ['/r/', '/join/', '/l/', '/lists/'].map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })));
}

const services = readGoogleServices(googleServicesFile);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: isProd ? 'Pudding' : 'Pudding (dev)',
  slug: 'fling',
  scheme: 'fling',
  version,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  runtimeVersion: { policy: 'appVersion' },
  updates: easProjectId ? { url: `https://u.expo.dev/${easProjectId}` } : undefined,
  android: {
    package: isProd ? 'de.garritfra.fling' : 'de.garritfra.fling.dev',
    versionCode,
    googleServicesFile,
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        category: ['BROWSABLE', 'DEFAULT'],
        data: appLinks(services.firebase?.projectId),
      },
    ],
    // Only the development build needs the overlay permission (error display); the app never needs file access.
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      ...(isProd ? ['android.permission.SYSTEM_ALERT_WINDOW'] : []),
    ],
    adaptiveIcon: {
      backgroundColor: '#F8BFC0',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  web: { output: 'single', favicon: './assets/images/favicon.png' },
  plugins: [
    'expo-router',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/crashlytics',
    '@react-native-google-signin/google-signin',
    ['expo-notifications', { icon: './assets/images/notification-icon.png', color: '#9A4E15' }],
    // Receives links and text that other apps share, to import a recipe.
    ['expo-sharing', { android: { enabled: true, singleShareMimeTypes: ['text/plain'] } }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    variant,
    ...services,
    eas: easProjectId ? { projectId: easProjectId } : undefined,
  },
});
