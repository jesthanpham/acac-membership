import type { DoorCheckInResult } from '@/data/events';
import type { IconName } from '@/ui/Icon';
import { color } from '@/ui/theme';

/** What the door screen can say about a card. `own-retry`: our own earlier try, which timed out but was saved. */
export type DoorLook = 'member' | 'no-photo' | 'own-retry' | 'duplicate' | 'not-member' | 'not-card' | 'no-answer' | 'no-event';

export type DoorMessage = {
  look: DoorLook;
  words: string;
  person?: { name: string; photoPath: string | null };
  /** When this check-in was saved, if it was: "7:42 pm". */
  checkedInAt?: string;
};

/** Each has its own icon and words as well as a colour, so nobody has to tell the colours apart. */
export const LOOKS: Record<DoorLook, { icon: IconName; bg: string; text: string }> = {
  member: { icon: 'check', bg: color.success, text: color.onDark },
  'no-photo': { icon: 'warning', bg: color.warningField, text: color.onAmber },
  // Not green: the app can't tell our own saved try from a card somebody else just used.
  'own-retry': { icon: 'info', bg: color.warningField, text: color.onAmber },
  duplicate: { icon: 'clock', bg: color.duplicate, text: color.onDark },
  'not-member': { icon: 'cross', bg: color.neutral, text: color.onDark },
  'not-card': { icon: 'ban', bg: color.error, text: color.onDark },
  'no-answer': { icon: 'offline', bg: color.error, text: color.onDark },
  'no-event': { icon: 'warning', bg: color.error, text: color.onDark },
};

export const NOT_A_CARD: DoorMessage = { look: 'not-card', words: 'Not an ACAC card' };
export const NO_ANSWER: DoorMessage = { look: 'no-answer', words: "Couldn't check. Look at their card instead." };
export const NO_EVENT: DoorMessage = { look: 'no-event', words: "This event doesn't exist" };

/** A member whose photo can't be compared: still checked in, but amber, and the exec looks at ID. */
export const photoMissing = (m: DoorMessage): DoorMessage => ({ ...m, look: 'no-photo', words: "Photo didn't load. Check ID." });

const CHECK_ID = 'Paid, no approved photo. Check ID.';

const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit', hour12: true });

/** "7:42 pm", Ottawa time. */
export function doorTime(at: Date): string {
  const parts = timeFmt.formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('hour')}:${get('minute')} ${get('dayPeriod').toLowerCase()}`;
}

/** `now`: the time by the server's clock, for a check-in saved just now. */
export function doorMessage(res: DoorCheckInResult, ownRetry: boolean, now: Date): DoorMessage {
  const person = { name: res.member.name, photoPath: res.member.photoPath };
  switch (res.outcome) {
    case 'member':
      return { look: 'member', words: 'Member price', person, checkedInAt: doorTime(now) };
    case 'member-no-photo':
      return { look: 'no-photo', words: CHECK_ID, person, checkedInAt: doorTime(now) };
    case 'not-member':
      return { look: 'not-member', words: 'Not paid: regular price', person };
    case 'duplicate': {
      const first = res.firstScannedAt ? doorTime(res.firstScannedAt) : undefined;
      if (ownRetry) {
        return person.photoPath
          ? { look: 'own-retry', words: 'Already saved. Member price if the photo matches.', person, checkedInAt: first }
          : { look: 'no-photo', words: CHECK_ID, person, checkedInAt: first };
      }
      return { look: 'duplicate', words: first ? `Already checked in at ${first}` : 'Already checked in', person };
    }
  }
}
