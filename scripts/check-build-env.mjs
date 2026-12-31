// Stops `npm run build:web` before it builds when a Firebase setting is missing. Without this the build succeeds and
// the deployed app can't start. Reads .env the way `expo export` does, with Expo's own loader. Prints names only.
import { createRequire } from 'node:module';

const NAMES = [
  'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID',
];

// @expo/env comes with Expo's command line tool, not with us, so it is looked up from there.
const fromExpo = createRequire(createRequire(import.meta.url).resolve('expo/package.json'));
const { loadProjectEnv } = createRequire(fromExpo.resolve('@expo/cli/package.json'))('@expo/env');

// `expo export` always reads the production files, and what is already set in the shell wins over them.
loadProjectEnv(process.cwd(), { mode: 'production', silent: true, systemEnv: process.env });

// The same test as src/firebase.ts: an emulator build needs none of these.
const missing = process.env.EXPO_PUBLIC_USE_EMULATORS === '1' ? [] : NAMES.filter((name) => !process.env[name]?.trim());

if (missing.length) {
  console.error(`check-build-env: not building. These settings are missing or empty:\n${missing.map((name) => `  ${name}`).join('\n')}`);
  console.error('Put them in .env in the project folder (see docs/LAUNCH.md step 0).');
  process.exit(1);
}
