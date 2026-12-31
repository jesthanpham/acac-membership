import { limiter, logEntry, readReport } from '../../../functions/src/failureReport';
import { cleanMessage, cleanScreen, cleanStack, describeFailure, isExpected } from '../describeFailure';

const NOW = new Date('2027-01-14T17:00:00Z');
const UID = 'q8ZkP2sLw0XbN4vRt7YcA1dEf3Gh';
const coded = (code: string, message = 'x') => Object.assign(new Error(message), { code });

describe('nothing about a person is in a report', () => {
  test.each([
    ['a document path', `No document to update: projects/p/databases/(default)/documents/users/${UID}`],
    ['an email', 'No entry for ann.lee@example.com'],
    ['an id', `Unknown member ${UID}`],
    ['quoted text with quotes in it', `Bad row: "{"name":"Ann Lee"}" is wrong`],
    ['a phone number', 'Called 6135551234'],
  ])('%s', (_n, message) => {
    const clean = cleanMessage(message);
    for (const secret of [UID, 'ann', 'Ann', 'Lee', '6135551234']) expect(clean).not.toContain(secret);
  });

  test('text that could not be read is not repeated', () => {
    let error: unknown;
    try {
      JSON.parse('Ann Lee,ann@example.com');
    } catch (e) {
      error = e;
    }
    expect(describeFailure('importList', error, '/import', NOW)).toMatchObject({ kind: 'SyntaxError', message: '' });
  });

  test("Firebase's text is dropped: its code says enough", () => {
    const report = describeFailure('memberSave', coded('permission-denied', `users/${UID} ann@example.com`), `/members/${UID}`, NOW);
    expect(report).toEqual({ where: 'memberSave', kind: 'permission-denied', message: '', stack: '', screen: '/members/[id]', at: NOW.toISOString() });
  });

  test('ids are taken out of the address', () => {
    expect(cleanScreen('/events/Ab3dEf6hIj9kLm2nOp5q/scan')).toBe('/events/[id]/scan');
    expect(cleanScreen('/manage-partners')).toBe('/manage-partners');
    expect(cleanScreen('/')).toBe('/');
  });
});

test('what a programming error says is kept', () => {
  expect(cleanMessage("Cannot read properties of undefined (reading 'photoPath')")).toBe("Cannot read properties of undefined (reading 'photoPath')");
});

const SITE = 'https://acacapp-47347.web.app/_expo/static/js/web';
test('Chrome and Safari stacks come out the same, with only our own files', () => {
  const chrome = `TypeError: ann@example.com\n    at pay (${SITE}/[uid]-1a2b.js:3:450)\n    at async ${SITE}/entry-9f.js:1:22\n    at x (chrome-extension://abc/x.js:1:2)`;
  const safari = `pay@${SITE}/[uid]-1a2b.js:3:450\n@${SITE}/entry-9f.js:1:22\n[native code]`;
  const clean = '    at pay (web/[uid]-1a2b.js:3:450)\n    at anonymous (web/entry-9f.js:1:22)';
  expect(cleanStack(chrome)).toBe(clean);
  expect(cleanStack(safari)).toBe(clean);
});

test.each([
  ['a wrong password', coded('auth/invalid-credential'), true],
  ['no connection to Firestore', coded('unavailable'), true],
  ['a download that failed', new TypeError('Failed to fetch'), true],
  ['a save that timed out', coded('app/save-timeout'), false],
  ['too many sign-ups from one place, such as the booth', coded('auth/too-many-requests'), false],
  ['a refused save', coded('permission-denied'), false],
  ['a string', 'Camera not found.', false],
  ['nothing', undefined, false],
])('%s: expected is %#', (_n, e, expected) => {
  expect(isExpected(e)).toBe(expected);
});

describe('the server', () => {
  const crash = Object.assign(new TypeError("undefined is not an object (evaluating 'a.b')"), {
    stack: Array.from({ length: 30 }, (_, i) => `f${i}@${SITE}/+not-found-8e.js:1:${i + 1}`).join('\n'),
  });

  test.each([
    ['a code', coded('storage/retry-limit-exceeded')],
    ['an App Check code', coded('appCheck/recaptcha-error')],
    ['a crash', crash],
    ['a string', 'Camera not found.'],
    ['undefined', undefined],
    ['a very long text', new Error('a b '.repeat(900))],
    ['line breaks', new Error('one\ntwo\r\nthree')],
  ])('takes what the app sends: %s', (_n, e) => {
    const report = describeFailure('crash', e, `/events/${UID}/scan`, NOW);
    expect(readReport(JSON.parse(JSON.stringify(report)))).toEqual(report);
  });

  const good = describeFailure('crash', crash, '/', NOW);
  test.each([
    ['nothing', null],
    ['a missing part', { ...good, kind: undefined }],
    ['an email in the text', { ...good, message: 'ann@example.com' }],
    ['a long text', { ...good, message: 'x'.repeat(201) }],
    ['a free-form stack', { ...good, stack: 'anything' }],
    ['a stack with a line too many', { ...good, stack: `${good.stack}\n${good.stack}` }],
    ['a label with spaces', { ...good, where: 'a b' }],
  ])('refuses %s', (_n, data) => {
    expect(readReport(data)).toBeNull();
  });

  test('drops extra fields', () => {
    expect(readReport({ ...good, uid: UID })).toEqual(good);
  });

  test('Error Reporting gets a stack it can read, or else the label to group by', () => {
    expect(logEntry(good, 'Safari').message).toMatch(/^TypeError: undefined is not .+ \(crash\)\n {4}at f0 \(web\//);
    const refused = logEntry(describeFailure('doorCheckIn', coded('permission-denied'), '/', NOW), 'Safari');
    expect(refused.message).toBe('doorCheckIn permission-denied');
    expect(refused.context.reportLocation.functionName).toBe('doorCheckIn');
  });

  test('takes only so many a minute', () => {
    const may = limiter(2, 1000);
    expect([may(0), may(1), may(2), may(1000)]).toEqual([true, true, false, true]);
  });
});
