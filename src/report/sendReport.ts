import { httpsCallable } from 'firebase/functions';
import { functions } from '@/firebase';
import type { SendReport } from './reportFailure';

const TIMEOUT_MS = 15_000;

/** Hands a report to the reportFailure Cloud Function, which writes it where Google's Error Reporting looks. */
export const sendReport: SendReport = async (report) => {
  try {
    await httpsCallable(functions, 'reportFailure', { timeout: TIMEOUT_MS })(report);
  } catch (e) {
    // Refused as malformed: it would be refused every time, and hold up the ones behind it.
    if ((e as { code?: string } | null)?.code !== 'functions/invalid-argument') throw e;
  }
};
