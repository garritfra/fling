import { getCrashlytics, recordError } from '@react-native-firebase/crashlytics';

// Native crashes are reported without any code. JavaScript errors only are once Crashlytics has been loaded, which
// installs its global error handler. Debug builds report nothing.
//
// Leave `crashlytics_javascript_exception_handler_chaining_enabled` in firebase.json on, against the advice of the
// documentation: without it, the app exits before the report is stored, and most reports are lost.
getCrashlytics();

/**
 * For errors while rendering: React Native does not pass them to the global error handler, so they would not be
 * reported. They are not reported as fatal, because that handler may close the app, and with it the crash screen.
 */
export function reportRenderError(error: Error): void {
  recordError(getCrashlytics(), error);
}
