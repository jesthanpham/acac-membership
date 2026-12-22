import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../../firebase.json';
import manifest from '../../public/manifest.json';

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

describe('head injection', () => {
  const EXPO_HTML = `<html><head>
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <title>ACAC</title>
  <link rel="icon" href="/favicon.ico" /></head><body></body></html>`;
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'inject-head-'));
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

  test('the browser bar and the splash screen use the same colour', () => {
    const page = inject(EXPO_HTML);
    page.run();
    const themeColor = /name="theme-color" content="([^"]+)"/.exec(page.read())?.[1];
    expect([themeColor, manifest.theme_color, manifest.background_color]).toEqual(['#f6f3ec', '#f6f3ec', '#f6f3ec']);
  });

  test.each([
    ['title', '<title>ACAC</title>'],
    ['favicon', '<link rel="icon" href="/favicon.ico" />'],
    ['viewport', 'name="viewport"'],
    ['</head>', '</head>'],
  ])('stops the build and leaves the file alone when the %s is missing', (name, part) => {
    const html = EXPO_HTML.replace(part, '');
    const page = inject(html);
    expect(page.run).toThrow(new RegExp(`could not find .*${name}`));
    expect(page.read()).toBe(html);
  });
});
