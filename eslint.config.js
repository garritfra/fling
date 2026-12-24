// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // The main entry point would put all 19 icon fonts into the Android app.
    rules: { 'no-restricted-imports': ['error', { name: '@expo/vector-icons', message: "Use '@expo/vector-icons/Ionicons'." }] },
  },
  {
    // Which way imports go, see “Structure” in docs/development.md. Screens may use everything below them.
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: ['./src/ui', './src/lib', './src/i18n'],
              from: ['./src/core', './src/catalog', './src/modules', './src/legacy', './src/assistant', './src/app'],
              message: 'Shared building blocks do not know the features.',
            },
            {
              target: './src/core/*.{ts,tsx}',
              from: ['./src/catalog', './src/modules', './src/legacy', './src/assistant', './src/app'],
              message: 'Only the screens of the core may use the catalog, modules and the import.',
            },
            {
              target: './src/catalog/api.ts',
              from: ['./src/modules', './src/legacy', './src/assistant', './src/app'],
              message: 'The modules build on the data of the catalog, not the other way around.',
            },
          ],
        },
      ],
    },
  },
  { ignores: ['dist/*', 'node_modules/*', 'functions/lib/*', 'functions/node_modules/*'] },
]);
