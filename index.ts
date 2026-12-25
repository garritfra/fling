// Before the router, which reads the address.
import './src/core/startLink';
import 'expo-router/entry';
// After the router.
import './src/core/crashReporting';
// Assistants can start the app without its UI.
import './src/assistant/register';
