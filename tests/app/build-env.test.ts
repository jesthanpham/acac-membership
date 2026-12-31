import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pkg from '../../package.json';

const SCRIPT = join(__dirname, '../../scripts/check-build-env.mjs');
const NAMES = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID'].map((n) => `EXPO_PUBLIC_FIREBASE_${n}`);
const ALL = Object.fromEntries(NAMES.map((name) => [name, `made-up-${name.toLowerCase()}`]));
const without = (...names: string[]) => Object.fromEntries(Object.entries(ALL).filter(([name]) => !names.some((n) => name.endsWith(n))));
const dotenv = (values: Record<string, string>) => Object.entries(values).map(([name, value]) => `${name}=${value}\n`).join('');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'build-env-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// The real script, in a folder with only these .env files and only these variables: nothing from this computer.
function check(shell: Record<string, string> = {}, files: Record<string, string> = {}) {
  for (const [file, content] of Object.entries(files)) writeFileSync(join(dir, file), content);
  const env = { PATH: process.env.PATH, ...shell } as unknown as NodeJS.ProcessEnv;
  const run = spawnSync(process.execPath, [SCRIPT], { cwd: dir, env, encoding: 'utf8' });
  const output = run.stdout + run.stderr;
  expect(output).not.toContain('made-up');
  return { status: run.status, stderr: run.stderr, named: NAMES.filter((name) => output.includes(name)) };
}

test('build:web checks the settings before it builds anything', () => {
  expect(pkg.scripts['build:web']).toMatch(/^node scripts\/check-build-env\.mjs && expo export /);
});

test.each([
  ['the shell', ALL, {}],
  ['.env', {}, { '.env': dotenv(ALL) }],
  ['.env.production', {}, { '.env.production': dotenv(ALL) }],
])('passes when all six are set in %s', (_, shell, files) => {
  expect(check(shell, files)).toEqual({ status: 0, stderr: '', named: [] });
});

test('names the one that is missing, and says where to put it', () => {
  const run = check({}, { '.env': dotenv(without('APP_ID')) });
  expect(run.status).toBe(1);
  expect(run.named).toEqual(['EXPO_PUBLIC_FIREBASE_APP_ID']);
  expect(run.stderr).toContain('.env');
  expect(run.stderr).toContain('docs/LAUNCH.md step 0');
});

test('names every one that is missing, and none that are set', () => {
  const run = check(without('API_KEY', 'PROJECT_ID', 'APP_ID'));
  expect(run.status).toBe(1);
  expect(run.named).toEqual(['EXPO_PUBLIC_FIREBASE_API_KEY', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID', 'EXPO_PUBLIC_FIREBASE_APP_ID']);
});

test('names all six when there is no .env at all', () => {
  expect(check()).toMatchObject({ status: 1, named: NAMES });
});

test.each([
  ['empty', ''],
  ['only spaces', '"   "'],
])('a value that is %s counts as missing', (_, value) => {
  const run = check({}, { '.env': dotenv({ ...ALL, EXPO_PUBLIC_FIREBASE_APP_ID: value }) });
  expect(run).toMatchObject({ status: 1, named: ['EXPO_PUBLIC_FIREBASE_APP_ID'] });
});

// The same order as `expo export`: the shell, then .env.production.local, .env.local, .env.production and .env.
test.each(['.env.production.local', '.env.local', '.env.production'])('%s wins over .env', (file) => {
  const emptied = 'EXPO_PUBLIC_FIREBASE_APP_ID=\n';
  expect(check({}, { '.env': dotenv(ALL), [file]: emptied })).toMatchObject({ status: 1, named: ['EXPO_PUBLIC_FIREBASE_APP_ID'] });
  expect(check({}, { '.env': emptied, [file]: dotenv(ALL) })).toMatchObject({ status: 0 });
});

test('the shell wins over the files, even when its value is empty', () => {
  const run = check({ EXPO_PUBLIC_FIREBASE_APP_ID: '' }, { '.env': dotenv(ALL) });
  expect(run).toMatchObject({ status: 1, named: ['EXPO_PUBLIC_FIREBASE_APP_ID'] });
});

test.each(['development', 'test'])('reads the production files even with NODE_ENV=%s in the shell, as expo export does', (mode) => {
  expect(check({ NODE_ENV: mode }, { '.env.local': dotenv(ALL) })).toMatchObject({ status: 0 });
  rmSync(join(dir, '.env.local'));
  expect(check({ NODE_ENV: mode }, { [`.env.${mode}`]: dotenv(ALL) })).toMatchObject({ status: 1, named: NAMES });
});

test('ignores the .env files when Expo would (EXPO_NO_DOTENV)', () => {
  expect(check({ EXPO_NO_DOTENV: '1' }, { '.env': dotenv(ALL) })).toMatchObject({ status: 1, named: NAMES });
});

test.each([
  ['the shell', { EXPO_PUBLIC_USE_EMULATORS: '1' }, {}],
  ['.env', {}, { '.env': 'EXPO_PUBLIC_USE_EMULATORS=1\n' }],
])('an emulator build set in %s needs none of them', (_, shell, files) => {
  expect(check(shell, files)).toEqual({ status: 0, stderr: '', named: [] });
});

test.each(['0', 'true', ' 1'])('EXPO_PUBLIC_USE_EMULATORS="%s" is not an emulator build', (value) => {
  expect(check({ EXPO_PUBLIC_USE_EMULATORS: value })).toMatchObject({ status: 1, named: NAMES });
});
