import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { version } from './package.json';

// Two Firebase projects: `development` (tests, emulator) and `production` (the real list).
// The variant is set via APP_VARIANT (eas.json sets it per build profile).
const variant = process.env.APP_VARIANT === 'production' ? 'production' : 'development';
const isProd = variant === 'production';

// Google Play accepts each number only once: increase it before every upload.
const versionCode = 27;

const googleServicesFile = `./firebase/${isProd ? 'prod' : 'dev'}/google-services.json`;

/** Web client ID (OAuth client_type 3) from google-services.json, required for Google Sign-In + Firebase Auth. */
function readWebClientId(file: string): string | undefined {
  const fullPath = path.resolve(__dirname, file);
  if (!fs.existsSync(fullPath)) return undefined;
  const json = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const clients: { client_id: string; client_type: number }[] = json.client?.[0]?.oauth_client ?? [];
  return clients.find((c) => c.client_type === 3)?.client_id;
}

const easProjectId = process.env.EAS_PROJECT_ID;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: isProd ? 'Fling' : 'Fling (dev)',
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
    // Only the development build needs the overlay permission (error display); the app never needs file access.
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      ...(isProd ? ['android.permission.SYSTEM_ALERT_WINDOW'] : []),
    ],
    adaptiveIcon: {
      backgroundColor: '#EFD0CB',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  plugins: [
    'expo-router',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-google-signin/google-signin',
    ['expo-notifications', { icon: './assets/images/notification-icon.png', color: '#2F7D4F' }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    variant,
    googleWebClientId: readWebClientId(googleServicesFile),
    eas: easProjectId ? { projectId: easProjectId } : undefined,
  },
});
