// Expo Router ignores app/+html.tsx when web output is "single", so the installable-app tags are added to
// dist/index.html here, after `expo export` and before the service worker is generated (it hashes index.html).
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'dist/index.html';
const tags = `
    <link rel="manifest" href="/manifest.json" />
    <meta name="theme-color" content="#67a386" />
    <link rel="icon" type="image/png" href="/icons/favicon.png" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="ACAC" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  `;

let html = readFileSync(file, 'utf8');
if (html.includes('rel="manifest"')) process.exit(0);
html = html
  .replace('<title>ACAC</title>', '<title>ACAC Membership</title>')
  .replace(/<link rel="icon" href="\/favicon\.ico"\s*\/>/, '')
  .replace('content="width=device-width, initial-scale=1, shrink-to-fit=no"', 'content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"')
  .replace('</head>', `${tags}</head>`);
if (!html.includes('rel="manifest"')) throw new Error('could not inject head tags into dist/index.html');
writeFileSync(file, html);
console.log('injected manifest and icon tags into dist/index.html');
