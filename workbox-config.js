// Precaches the built app shell in dist/ and serves index.html for navigations (offline cold start).
// Firebase/Google API traffic is deliberately NOT cached: Firebase manages its own data, and the card's
// offline data is the localStorage snapshot.
module.exports = {
  globDirectory: 'dist',
  globPatterns: ['**/*.{html,js,css,woff,woff2,ttf,otf,png,jpg,svg,ico,json}'],
  globIgnores: [
    'sw.js',
    'workbox-*.js',
    '**/*.map',
    // Nothing on screen uses these, and each one makes a phone wait longer before its card works offline: the
    // home screen icons (the phone fetches those itself), and Expo Router's own pictures for headers we don't show.
    'icons/**',
    'favicon.ico',
    'metadata.json',
    'assets/node_modules/expo-router/**',
  ],
  swDest: 'dist/sw.js',
  navigateFallback: '/index.html',
  // Never treat API-style paths as app navigations.
  navigateFallbackDenylist: [/^\/__\//, /^\/_\//, /\.[a-z0-9]+$/i],
  // Expo puts a hash of the contents in these names, so a changed file always has a new name. Without this line the
  // worker downloads each one again in full on a first visit, right after the page did (about 600 KB on booth Wi-Fi).
  dontCacheBustURLsMatching: /[-.][0-9a-f]{32}(@\dx)?\.\w+$/,
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  // A new version waits until the app asks for it (src/pwa/updates.ts), so open tabs keep their build files.
  skipWaiting: false,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
};
