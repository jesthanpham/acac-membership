const config = require('../workbox-config');

const out = 'node_modules/.cache/e2e/dist';
module.exports = { ...config, globDirectory: out, swDest: `${out}/sw.js` };
