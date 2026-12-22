// Expo Router ignores app/+html.tsx when web output is "single", so the installable-app tags are added to
// dist/index.html here, after `expo export` and before the service worker is generated (it hashes index.html).
// Every edit must match: if Expo's HTML changes, the build stops here instead of shipping without the tags.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? 'dist/index.html';
const tags = `
    <link rel="manifest" href="/manifest.json" />
    <meta name="theme-color" content="#ffffff" />
    <link rel="icon" type="image/png" href="/icons/favicon.png" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="ACAC" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  `;

function fail(message) {
  console.error(`inject-head: ${message} (${file}). Update scripts/inject-head.mjs to match Expo's HTML.`);
  process.exit(1);
}

let html = readFileSync(file, 'utf8');
if (html.includes(tags)) {
  console.log(`inject-head: ${file} already has the tags`);
  process.exit(0);
}
if (/rel="manifest"|name="theme-color"/.test(html)) fail('found a manifest or theme-color tag this script did not write');

function edit(what, pattern, replacement) {
  if (!pattern.test(html)) fail(`could not find ${what}`);
  html = html.replace(pattern, replacement);
}

edit('the <title>', /<title>[^<]*<\/title>/, '<title>ACAC Membership</title>');
edit('the favicon link', /<link rel="icon"[^>]*>/, '');
edit('the viewport tag', /(<meta name="viewport" content=")([^"]*)(")/, (_, open, content, close) =>
  open + (content.includes('viewport-fit=') ? content.replace(/viewport-fit=[a-z]+/, 'viewport-fit=cover') : `${content}, viewport-fit=cover`) + close,
);
edit('</head>', /<\/head>/, () => `${tags}</head>`);

writeFileSync(file, html);
console.log(`inject-head: added the title, viewport, manifest and icon tags to ${file}`);
