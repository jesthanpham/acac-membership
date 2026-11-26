// Precaches the built app shell in dist/ and serves index.html for navigations (offline cold start).
// Firebase/Google API traffic is deliberately NOT cached: Firebase manages its own data, and the card's
// offline data is the localStorage snapshot.
module.exports = {
  globDirectory: 'dist',
  globPatterns: ['**/*.{html,js,css,woff,woff2,ttf,otf,png,jpg,svg,ico,json}'],
  globIgnores: ['sw.js', 'workbox-*.js', '**/*.map'],
  swDest: 'dist/sw.js',
  navigateFallback: '/index.html',
  // Never treat API-style paths as app navigations.
  navigateFallbackDenylist: [/^\/__\//, /^\/_\//, /\.[a-z0-9]+$/i],
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
};
