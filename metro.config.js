const { getDefaultConfig } = require('expo/metro-config');
const { join } = require('node:path');

const config = getDefaultConfig(__dirname);

// Firestore bundles re2js, a regular expression engine (41 KB compressed), only for regex and LIKE filters in its
// "pipeline" queries. The app has none of those, so the build gets a small stand-in that throws if it is ever used.
config.resolver.resolveRequest = (context, name, platform) =>
  name === 're2js'
    ? { type: 'sourceFile', filePath: join(__dirname, 'src/noRe2js.js') }
    : context.resolveRequest(context, name, platform);

module.exports = config;
