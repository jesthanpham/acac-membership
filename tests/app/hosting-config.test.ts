import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../../firebase.json';
import manifest from '../../public/manifest.json';

const { dontCacheBustURLsMatching: hashed } = require('../../workbox-config');

const { rewrites, headers } = config.hosting;

// A tab left open during a deploy asks for a chunk that is gone. It must get a 404, not index.html.
test('app routes fall back to index.html, but missing build files do not', () => {
  expect(rewrites).toEqual([{ source: '!/_expo/**', destination: '/index.html' }]);
});

// Hosting header rules match the requested path, so a rule for /_expo would also be sent with its 404s, and a phone
// could remember "missing" for a file that a rollback brings back. The service worker already keeps the build files.
test('only the icons get a lifetime; everything else, build files included, is revalidated', () => {
  expect(headers.map((h) => [h.source, h.headers[0].value])).toEqual([
    ['**', 'no-cache'],
    ['/icons/**', 'public, max-age=86400'],
  ]);
});

// The worker reuses the page's copy of these, so a match without a hash in its name could leave phones on an old file.
test.each([
  ['_expo/static/js/web/entry-15b2f9a6a5f073a92b954bdf6d08670b.js', true],
  ['_expo/static/js/web/[uid]-d5abc7403557bc17d9a3fe6044f751d5.js', true],
  ['assets/assets/brand/seal.35abe240c890887e4467f8fbf40c9194.png', true],
  ['assets/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png', true],
  ['index.html', false],
  ['favicon.ico', false],
  ['manifest.json', false],
  ['icons/icon-192.png', false],
])('%s: only names with a content hash skip the fresh download (%s)', (url, expected) => {
  expect(hashed.test(url)).toBe(expected);
});

describe('security headers on every page', () => {
  const all = headers.find((h) => h.source === '**')!.headers;
  const header = (key: string) => all.find((h) => h.key === key)?.value ?? '';
  const directive = (name: string) =>
    header('Content-Security-Policy')
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .find(([n]) => n === name)
      ?.slice(1);

  test('no other site can put the app in a frame, and only our own scripts and reCAPTCHA run', () => {
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
    expect(directive('script-src')).toEqual(["'self'", 'https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/']);
    expect(directive('frame-src')).toEqual(['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/']);
  });

  test('member photos can be shown from memory', () => {
    expect(directive('img-src')).toContain('blob:');
  });

  test('App Check can get its tokens', () => {
    expect(directive('connect-src')).toEqual(expect.arrayContaining(['https://content-firebaseappcheck.googleapis.com', 'https://www.google.com/recaptcha/']));
  });

  test('the app can reach our functions, and the scanner can start its worker', () => {
    const { prod } = JSON.parse(readFileSync(join(__dirname, '../../.firebaserc'), 'utf8')).projects;
    const region = /const REGION = '([^']+)'/.exec(readFileSync(join(__dirname, '../../functions/src/index.ts'), 'utf8'))?.[1];
    expect(directive('connect-src')).toContain(`https://${region}-${prod}.cloudfunctions.net`);
    expect(directive('worker-src')).toContain('blob:');
  });

  test('file types are not guessed and full addresses are not sent to other sites', () => {
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin']).toContain(header('Referrer-Policy'));
  });

  test('the scanner may use the camera, and only on our own pages', () => {
    expect(header('Permissions-Policy').split(/,\s*/)).toContain('camera=(self)');
  });
});

describe('head injection', () => {
  const EXPO_HTML = `<html><head>
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <title>ACAC</title>
  <link rel="icon" href="/favicon.ico" /></head><body><div id="root"></div></body></html>`;
  const SCRIPTS = '_expo/static/js/web';
  const HASH = '0123456789abcdef0123456789abcdef';
  const FIRST_SCREENS = ['_layout', 'welcome', 'join', 'sign-up', 'sign-in'].map((s) => `${s}-${HASH}.js`);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'inject-head-'));
    mkdirSync(join(dir, SCRIPTS), { recursive: true });
    for (const f of [...FIRST_SCREENS, `${FIRST_SCREENS[0]}.map`, `scan-${HASH}.js`]) writeFileSync(join(dir, SCRIPTS, f), '');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const inject = (html: string) => {
    const file = join(dir, 'index.html');
    writeFileSync(file, html);
    const run = () => execFileSync(process.execPath, [join(__dirname, '../../scripts/inject-head.mjs'), file], { stdio: 'pipe' });
    return { run, read: () => readFileSync(file, 'utf8') };
  };

  test('adds the installable-app tags, the title and the safe-area viewport', () => {
    const page = inject(EXPO_HTML);
    page.run();
    const html = page.read();
    expect(html).toContain('<title>ACAC Membership</title>');
    expect(html).toContain('shrink-to-fit=no, viewport-fit=cover"');
    expect(html).toContain('rel="manifest"');
    expect(html).not.toContain('/favicon.ico');
    page.run(); // a second run changes nothing
    expect(page.read()).toBe(html);
  });

  test('the page says it is loading, with a way to reload, before any script has arrived', () => {
    const page = inject(EXPO_HTML);
    page.run();
    const root = /<div id="root">(.*?)<\/div><link/s.exec(page.read())?.[1] ?? '';
    expect(root).toContain('Loading ACAC');
    expect(root).toMatch(/<a href=""[^>]*>[^<]*reload[^<]*<\/a>/i);
    // The Content-Security-Policy refuses inline scripts, so this must work without one.
    expect(root).not.toMatch(/<script|onclick=/i);
  });

  test('the first screens are fetched along with the main scripts, and no others', () => {
    const page = inject(EXPO_HTML);
    page.run();
    const preloaded = [...page.read().matchAll(/<link rel="preload" as="script" href="([^"]+)"/g)].map((m) => m[1]);
    expect(preloaded).toEqual(FIRST_SCREENS.map((f) => `/${SCRIPTS}/${f}`));
  });

  test('stops the build and leaves the file alone when a first screen has no script', () => {
    rmSync(join(dir, SCRIPTS, `join-${HASH}.js`));
    const page = inject(EXPO_HTML);
    expect(page.run).toThrow(/could not find the script for join/);
    expect(page.read()).toBe(EXPO_HTML);
  });

  test('the browser bar and the splash screen use the same colour', () => {
    const page = inject(EXPO_HTML);
    page.run();
    const themeColor = /name="theme-color" content="([^"]+)"/.exec(page.read())?.[1];
    expect([themeColor, manifest.theme_color, manifest.background_color]).toEqual(['#ffffff', '#ffffff', '#ffffff']);
  });

  test.each([
    ['title', '<title>ACAC</title>'],
    ['favicon', '<link rel="icon" href="/favicon.ico" />'],
    ['viewport', 'name="viewport"'],
    ['</head>', '</head>'],
    ['root element', '<div id="root"></div>'],
    ['</body>', '</body>'],
  ])('stops the build and leaves the file alone when the %s is missing', (name, part) => {
    const html = EXPO_HTML.replace(part, '');
    const page = inject(html);
    expect(page.run).toThrow(new RegExp(`could not find .*${name}`));
    expect(page.read()).toBe(html);
  });
});

test('the deploy keeps the built files under assets/node_modules, which the service worker saves for offline', () => {
  // Hosting would skip them, the rewrite would answer with index.html, and the worker would save that as the image.
  expect(config.hosting.ignore).not.toContain('**/node_modules/**');
});
