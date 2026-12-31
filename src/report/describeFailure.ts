/** What a failure report says. No names, emails, member ids or anything typed or scanned: see docs/DATA.md. */
export type FailureReport = {
  /** The label given in the code, such as "doorCheckIn". Search the repo for it. */
  where: string;
  /** Firebase's code ("permission-denied"), or the kind of error ("TypeError"). */
  kind: string;
  /** The cleaned error text. Empty when `kind` is a code, which says enough. */
  message: string;
  /** Which line of which build file, one per line. Empty when `kind` is a code. */
  stack: string;
  /** The screen's address, with ids taken out. */
  screen: string;
  /** ISO time on the phone. A report made on a bad connection is sent later. */
  at: string;
};

/** The person's own slip, or just no connection. The screen already says what to do and nothing in the app is broken. */
const EXPECTED_CODES = new Set([
  'auth/email-already-in-use',
  'auth/weak-password',
  'auth/invalid-email',
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/user-disabled',
  'auth/network-request-failed',
  'app/photo-limit',
  'unavailable',
  'functions/unavailable',
]);
/** A file that isn't a usable photo, something cut short on purpose, and a camera the person said no to. */
const EXPECTED_NAMES = new Set(['PhotoFileError', 'AbortError', 'NotAllowedError']);
/** How Chrome, Safari and Firefox say that a download failed. */
const NO_CONNECTION = /^(Failed to fetch|Load failed|NetworkError when attempting)/;

type ErrorLike = { code?: unknown; name?: unknown; message?: unknown; stack?: unknown };
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const like = (e: unknown): ErrorLike => (typeof e === 'object' && e !== null ? e : { message: e });

export function isExpected(e: unknown): boolean {
  const { code, name, message } = like(e);
  return EXPECTED_CODES.has(text(code)) || EXPECTED_NAMES.has(text(name)) || NO_CONNECTION.test(text(message));
}

/**
 * Error text without anything that could be about a person. Browsers quote the text they choked on, and Firebase
 * names the document, whose path holds a member id or an email.
 */
export function cleanMessage(raw: string): string {
  return raw
    .replace(/["“`{][\s\S]*["”`}]/g, '[text]') // first quote to last: the quoted text can hold quotes itself
    .replace(/\S*@\S*/g, '[email]')
    .replace(/\S*\/\S*/g, '[path]')
    .replace(/(?=[\w-]*\d)[\w-]{8,}|[\w-]{20,}/g, '[id]')
    .replace(/\d{4,}/g, '[number]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

const MAX_FRAMES = 12;
/** "at fn (https://site/_expo/static/js/web/entry-1a2b.js:1:234)" in Chrome, "fn@https://…:1:234" in Safari and Firefox. */
const FRAME = /^\s*(?:at (?:async )?(?:(.+?) \()?|(.*?)@)https?:\/\/[^/\s]+\/_expo\/static\/js\/([\w/+[\]().-]+\.js):(\d+):(\d+)\)?$/;

/** The lines of a stack that are in the app's own files, all written the way Chrome does. */
export function cleanStack(raw: string): string {
  return raw
    .split('\n')
    .flatMap((line) => {
      const m = FRAME.exec(line);
      if (!m) return [];
      const fn = (m[1] || m[2] || '').replace(/[^\w$. ]/g, '').slice(0, 60) || 'anonymous';
      return [`    at ${fn} (${m[3]}:${m[4]}:${m[5]})`];
    })
    .slice(0, MAX_FRAMES)
    .join('\n');
}

/** Our own addresses are lowercase words and hyphens. Every other part is an id. */
export function cleanScreen(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean).slice(0, 6);
  return `/${parts.map((p) => (/^[a-z-]{1,19}$/.test(p) ? p : '[id]')).join('/')}`;
}

export function describeFailure(where: string, e: unknown, pathname: string, now: Date): FailureReport {
  const { code, name, message, stack } = like(e);
  const base = { where, screen: cleanScreen(pathname), at: now.toISOString() };
  if (/^[a-z][A-Za-z/-]{1,60}$/.test(text(code))) return { ...base, kind: text(code), message: '', stack: '' };
  const kind = /^[A-Za-z]{1,40}$/.test(text(name)) ? text(name) : 'Error';
  return {
    ...base,
    kind,
    // A SyntaxError is about data that could not be read, and says what the data was.
    message: kind === 'SyntaxError' ? '' : cleanMessage(text(message)),
    stack: cleanStack(text(stack)),
  };
}
