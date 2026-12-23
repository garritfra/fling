export type EmulatorEnv = { useEmulator?: string; host?: string };

/** 10.0.2.2 is the host machine as seen from the Android emulator. */
const ANDROID_EMULATOR_HOST = '10.0.2.2';

/**
 * Host of the Firebase emulators, or null to talk to the real project. Only `development` may use them:
 * a production build that was bundled with the switch by accident must not leave real users without data.
 */
export function emulatorHost(variant: unknown, env: EmulatorEnv): string | null {
  if (variant !== 'development' || env.useEmulator !== 'true') return null;
  return env.host || ANDROID_EMULATOR_HOST;
}
