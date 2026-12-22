// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'functions/lib/*', 'test-results/*', 'playwright-report/*'],
  },
  // These run in Node, not in the app. Expo's config only knows the browser's globals.
  {
    files: ['scripts/**/*.mjs', '*.config.js', 'workbox-config.js'],
    languageOptions: { globals: { Buffer: 'readonly' } },
  },
  {
    files: ['*.config.js', 'workbox-config.js'],
    languageOptions: { sourceType: 'commonjs', globals: { __dirname: 'readonly', __filename: 'readonly' } },
  },
]);
