// Builds the app against the local emulators, starts them, and runs one Playwright project.
// Usage: node e2e/run.mjs <phone|screenshots> [Playwright options]
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Not dist/: that folder gets deployed, and this build only talks to the emulators.
const out = 'node_modules/.cache/e2e/dist';
const configFile = join(root, 'firebase.e2e.json');
const [project = 'phone', ...options] = process.argv.slice(2);

// Set here so that nothing from a real .env ends up in the build.
const env = {
  ...process.env,
  EXPO_PUBLIC_USE_EMULATORS: '1',
  EXPO_PUBLIC_FORCE_SW: '1',
  EXPO_PUBLIC_FIREBASE_API_KEY: 'demo-key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-acac.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'demo-acac',
  EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo-acac.appspot.com',
  EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
  EXPO_PUBLIC_FIREBASE_APP_ID: '1:000000000000:web:demo',
  PATH: `${join(root, 'node_modules/.bin')}:${process.env.PATH}`,
};

function run(command, args) {
  const { status } = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (status !== 0) throw new Error(`${command} ${args[0]} failed`);
}

/** firebase.json, serving our build, with the emulators' addresses added to what the pages may connect to. */
function writeConfig() {
  const config = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
  const { auth, firestore, storage, functions } = config.emulators;
  const emulators = [auth, firestore, storage, functions].map((e) => `http://127.0.0.1:${e.port}`).join(' ');
  const csp = config.hosting.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy');
  csp.value = csp.value.replace("connect-src 'self'", `connect-src 'self' ${emulators}`);
  config.hosting.public = out;
  config.emulators.ui.enabled = false;
  writeFileSync(configFile, JSON.stringify(config, null, 2));
}

try {
  // The same steps as `npm run build:web`, into our own folder.
  run('npm', ['--prefix', 'functions', 'run', 'build']);
  rmSync(join(root, out), { recursive: true, force: true });
  mkdirSync(join(root, out), { recursive: true });
  run('expo', ['export', '--platform', 'web', '--output-dir', out]);
  run('node', ['scripts/inject-head.mjs', `${out}/index.html`]);
  run('workbox', ['generateSW', 'e2e/workbox.config.js']);

  writeConfig();
  const tests = ['playwright', 'test', '--project', project, ...options].map((a) => JSON.stringify(a)).join(' ');
  run('firebase', ['emulators:exec', '--config', 'firebase.e2e.json', '--project', 'demo-acac', '--log-verbosity', 'QUIET', '--only', 'auth,firestore,storage,functions,hosting', tests]);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rmSync(configFile, { force: true });
}
