// Expo Router ignores app/+html.tsx when web output is "single", so the installable-app tags are added to
// dist/index.html here, after `expo export` and before the service worker is generated (it hashes index.html).
// Every edit must match: if Expo's HTML changes, the build stops here instead of shipping without the tags.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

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

// Shown until the app's scripts have arrived and React draws over it. On booth Wi-Fi that can take a while, and if
// a script never arrives this is all there is. No script here: the Content-Security-Policy refuses inline ones.
const loading =
  '<div style="flex:1;font-family:system-ui,-apple-system,sans-serif;padding:72px 24px;text-align:center;color:#555">' +
  '<p style="font-size:20px;color:#111;margin:0 0 12px">Loading ACAC…</p>' +
  '<p style="font-size:16px;margin:0">Taking a while? Check your connection, then <a href="" style="color:#111">reload the page</a>.</p>' +
  '</div>';

// The screens someone new sees first. Without this the phone only learns it needs each file after running the one
// before it, which costs a round trip each time. They are small (8 KB together), so the phone gets them all at once.
const FIRST_SCREENS = ['_layout', 'welcome', 'join', 'sign-up', 'sign-in'];
const SCRIPTS = '/_expo/static/js/web';

function preloads() {
  const folder = join(dirname(file), SCRIPTS);
  const files = existsSync(folder) ? readdirSync(folder) : [];
  return FIRST_SCREENS.map((screen) => {
    const found = files.filter((f) => f.startsWith(`${screen}-`) && /^[0-9a-f]{32}\.js$/.test(f.slice(screen.length + 1)));
    if (!found.length) fail(`could not find the script for ${screen}`);
    return found.map((f) => `<link rel="preload" as="script" href="${SCRIPTS}/${f}" />`).join('');
  }).join('');
}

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
edit('the empty root element', /<div id="root"><\/div>/, () => `<div id="root">${loading}</div>`);

edit('</body>', /<\/body>/, () => `${preloads()}</body>`);

writeFileSync(file, html);
console.log(`inject-head: added the title, viewport, manifest and icon tags, the loading text and the preloads to ${file}`);
