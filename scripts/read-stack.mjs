// Turns the lines of an error report ("at t (web/entry-1a2b.js:1:234)") into our own files and line numbers.
// Usage: paste the report into `npm run read-stack`, then press Ctrl+D. Reads the source maps `npm run build:web`
// leaves in dist/, so dist/ must still be the build that was deployed.
import { existsSync, readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { join } from 'node:path';

const folder = join(process.env.DIST_DIR ?? 'dist', '_expo/static/js');
const maps = new Map();
let missing = false;

function mapFor(file) {
  if (!maps.has(file)) {
    const path = join(folder, `${file}.map`);
    maps.set(file, existsSync(path) ? new SourceMap(JSON.parse(readFileSync(path, 'utf8'))) : null);
  }
  return maps.get(file);
}

for (const line of readFileSync(0, 'utf8').split(/\r?\n/)) {
  const m = /^(\s*at .*) \((web\/[^:]+\.js):(\d+):(\d+)\)\s*$/.exec(line);
  const map = m && !m[2].includes('..') ? mapFor(m[2]) : null;
  if (m && !map) missing = true;
  // Stacks count columns from 1, source maps from 0.
  const from = map?.findEntry(Number(m[3]) - 1, Number(m[4]) - 1);
  console.log(from?.originalSource ? `${m[1]} (${from.originalSource.replace(/^\/+/, '')}:${from.originalLine + 1})` : line);
}
if (missing) {
  console.error('\nSome files are not in dist/. Check out the commit that was deployed, run `npm run build:web`, and try again.');
  process.exitCode = 1;
}
