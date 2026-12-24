// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // The main entry point would put all 19 icon fonts into the Android app.
    rules: { 'no-restricted-imports': ['error', { name: '@expo/vector-icons', message: "Use '@expo/vector-icons/Ionicons'." }] },
  },
  { ignores: ['dist/*', 'node_modules/*', 'functions/lib/*', 'functions/node_modules/*'] },
]);
