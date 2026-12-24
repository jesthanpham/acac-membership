/**
 * Shared set-up for the owner's by-hand Admin SDK scripts (delete-member.mjs, orphan-photos.mjs).
 * Not part of the app or the Cloud Functions: nothing imports this from app/, src/ or functions/, and
 * firebase.json deploys neither this folder nor those folders' imports.
 */
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

// firebase-admin is installed under functions/, so resolve it from there (no NODE_PATH needed).
const require = createRequire(new URL('../../functions/package.json', import.meta.url));

export class Refusal extends Error {
  constructor(message, code = 2) {
    super(message);
    this.exitCode = code;
  }
}

const EMULATOR_HOSTS = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST'];

/**
 * Connect the Admin SDK. The project must be named explicitly (never read from the environment).
 * A demo- project exists only in the emulators, so it needs all three emulator hosts set; a real project
 * must have none set, so a half-configured shell can't send some calls to the emulator and some to the live
 * project. A real project uses Application Default Credentials (gcloud auth application-default login).
 */
export function connect(project, bucketName) {
  if (!project || !/^[a-z][a-z0-9-]{3,29}$/.test(project)) {
    throw new Refusal('Pass --project <project id> (for the emulators: demo-acac).', 1);
  }
  const set = EMULATOR_HOSTS.filter((k) => process.env[k]);
  const demo = project.startsWith('demo-');
  if (demo && set.length !== EMULATOR_HOSTS.length) {
    throw new Refusal(
      `${project} only exists in the emulators. Set ${EMULATOR_HOSTS.filter((k) => !process.env[k]).join(', ')} ` +
        '(or run this through firebase emulators:exec).',
    );
  }
  if (!demo && set.length > 0) {
    throw new Refusal(`${set.join(', ')} is set, but ${project} is not a demo- project. Unset it, or use the emulator project.`);
  }
  // The emulators need no Google credentials. Without this, google-auth-library still looks for a Google Cloud
  // metadata server, and on some hosts (GitHub's runners) that puts a warning on stderr.
  if (demo) process.env.METADATA_SERVER_DETECTION ??= 'none';
  const admin = require('firebase-admin');
  const bucket = bucketName ?? (demo ? `${project}.appspot.com` : `${project}.firebasestorage.app`);
  admin.initializeApp({ projectId: project, storageBucket: bucket });
  return {
    admin,
    auth: admin.auth(),
    db: admin.firestore(),
    bucket: admin.storage().bucket(),
    project,
    live: !demo,
  };
}

/** Read one typed line from stdin. Null if stdin ends first. */
export function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    let answered = false;
    process.stdout.write(question);
    rl.once('line', (line) => {
      answered = true;
      rl.close();
      resolve(line.trim());
    });
    rl.once('close', () => {
      if (!answered) resolve(null);
    });
  });
}

/** util.parseArgs, but a bad flag is a one-line usage error instead of a stack trace. */
export function parseArguments(config, usage) {
  try {
    return parseArgs({ allowPositionals: true, ...config });
  } catch (e) {
    throw new Refusal(`${e.message}\n${usage}`, 1);
  }
}

export const normalizeEmail = (e) => String(e ?? '').trim().toLowerCase();

/** Exit once stdout and stderr have been written. process.exit() right after a long console.log cuts piped output short. */
function exitAfterFlush(code) {
  process.stderr.write('', () => process.stdout.write('', () => process.exit(code)));
}

/** Run main(); print a Refusal as one line and exit with its code. */
export function run(main) {
  main().then(
    (code) => exitAfterFlush(code ?? 0),
    (e) => {
      if (e instanceof Refusal) {
        console.error(e.message);
        exitAfterFlush(e.exitCode);
        return;
      }
      console.error(e);
      exitAfterFlush(3);
    },
  );
}
