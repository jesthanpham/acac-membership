import config from '../../firebase.json';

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
