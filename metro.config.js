const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// react-native-firebase only exists for Android and iOS. The Firebase JS SDK has the same functions, so in the
// browser it takes its place. What differs is in the `.web` files next to the native ones, see src/core/firebaseApp.web.ts.
const nativeFirebase = /^@react-native-firebase\/(app|auth|firestore)$/;

config.resolver.resolveRequest = (context, moduleName, platform) =>
  context.resolveRequest(
    context,
    platform === 'web' ? moduleName.replace(nativeFirebase, 'firebase/$1') : moduleName,
    platform,
  );

// PRIVACY.md is shown in the app.
config.resolver.sourceExts.push('md');
config.transformer.babelTransformerPath = require.resolve('./metro.markdown.js');

// In the browser, the app config (with the Firebase project) becomes part of the cached code. Without its own cache,
// a production build could contain the development project of the build before it.
config.cacheVersion = process.env.APP_VARIANT === 'production' ? 'production' : 'development';

module.exports = config;
