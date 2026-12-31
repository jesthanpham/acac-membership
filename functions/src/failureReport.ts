/** A failure on someone's phone, as src/report/describeFailure.ts sends it. */
export type FailureReport = { where: string; kind: string; message: string; stack: string; screen: string; at: string };

/** What each part may look like. Anyone can call the function, so nothing else gets into the log. */
const SHAPE: Record<keyof FailureReport, RegExp> = {
  where: /^[a-zA-Z]{1,40}$/,
  kind: /^[A-Za-z][A-Za-z/-]{0,60}$/,
  message: /^[^\n\r@]{0,200}$/,
  stack: /^( {4}at [\w$. ]{1,60} \([\w/+[\]().-]{1,120}:\d{1,9}:\d{1,9}\)(\n(?! *$)|$)){0,12}$/,
  screen: /^\/[a-z/[\]-]{0,120}$/,
  at: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
};

/** The report, or null if any part is missing or not in the expected form. Extra fields are dropped. */
export function readReport(data: unknown): FailureReport | null {
  if (typeof data !== 'object' || data === null) return null;
  const out = {} as FailureReport;
  for (const key of Object.keys(SHAPE) as (keyof FailureReport)[]) {
    const value = (data as Record<string, unknown>)[key];
    if (typeof value !== 'string' || !SHAPE[key].test(value)) return null;
    out[key] = value;
  }
  return out;
}

/**
 * The log entry that Google's Error Reporting turns into an error, and an email the first time it sees one. Errors
 * with a stack are grouped by it; the others by `functionName` and the first words of the message.
 */
export function logEntry(r: FailureReport, browser: string) {
  const title = `${r.stack ? `${r.kind}: ` : `${r.where} ${r.kind} `}${r.message}`.trim();
  return {
    '@type': 'type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent',
    message: r.stack ? `${title} (${r.where})\n${r.stack}` : title,
    serviceContext: { service: 'acac-app' },
    context: { reportLocation: { filePath: 'app', lineNumber: 1, functionName: r.where } },
    where: r.where,
    screen: r.screen,
    happenedAt: r.at,
    browser: browser.slice(0, 200),
  };
}

/** Lets `max` calls through per `ms`. Counts in this instance only, so the function must run as a single one. */
export function limiter(max: number, ms: number): (now: number) => boolean {
  let startedAt = -Infinity;
  let used = 0;
  return (now) => {
    if (now - startedAt >= ms) {
      startedAt = now;
      used = 0;
    }
    return ++used <= max;
  };
}
