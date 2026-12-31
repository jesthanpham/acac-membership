import type { Timestamp } from 'firebase/firestore';

export type Role = 'member' | 'exec' | 'owner';
export type PaymentMethod = 'cash' | 'etransfer' | 'imported';

export interface UserDoc {            // users/{uid}
  name: string;
  searchName: string;                 // name lowercased, for exec search
  email: string;                      // lowercased
  role: Role;
  photoPath: string | null;           // approved photo, shown on the card
  pendingPhotoPath: string | null;    // awaiting exec approval
  createdAt: Timestamp;
  memberNo: number | null;            // given with the first payment, then never changed or reused; missing until then
}
export interface PhotoUploadsDoc {    // photoUploads/{uid}
  count: number;                      // photos sent so far; also the name of the last one, e.g. 3.jpg
  lastAt: Timestamp;
}
export interface MemberCounterDoc {   // counters/members
  next: number;                       // the next member number to give out; no doc yet means 1
  lastUid: string;                    // who got the last one, so the rules can check the two writes together
}
/** A payment that was undone and then replaced by a new one. */
export interface UndonePayment {
  method: PaymentMethod;
  markedBy: string | null;
  markedByName: string | null;
  paidAt: Timestamp;
  voidedAt: Timestamp | null;
  voidedBy: string | null;
  idChecked?: true | null;            // always written now, null if the payment had none; missing on old entries
  carriedOver?: true | null;          // the same
}
export interface MembershipDoc {      // memberships/{year}_{uid}
  uid: string;
  year: string;                       // "2026-27"
  method: PaymentMethod;
  markedBy: string | null;            // exec uid; null for an imported one claimed before importedBy existed
  markedByName?: string | null;       // the exec's name at the time; missing on old docs
  paidAt: Timestamp;                  // for imported: when it was claimed, not when they paid
  voidedAt?: Timestamp | null;        // set when an exec undid the payment; missing on old docs
  voidedBy?: string | null;
  // An imported payment an exec records has one of these two, or the rules refuse it. Cash and e-transfer have neither,
  // and nor do imported ones the server claimed or that were saved before these existed.
  idChecked?: true | null;            // matched by hand after checking their ID against the name on the list
  carriedOver?: true | null;          // carried over by an import from last year's match
  previous?: UndonePayment[];         // undone payments this one replaced, oldest first; missing if none
}
export interface ImportedMemberDoc {  // importedMembers/{email}
  name: string;
  email: string;
  year: string;
  claimedBy: string | null;
  importedBy?: string;                // exec uid; missing on old docs
}
export interface EventDoc {           // events/{eventId}
  name: string;
  date: string;                       // "YYYY-MM-DD"
  createdBy: string;
  nonMemberCount?: number;            // only on events made before the count moved to its own doc, or by an old phone
}
/** Apart from the event, which every check-in reads, so that counting someone doesn't make a check-in start over. */
export interface NonMemberCountDoc {  // events/{eventId}/counts/nonMembers
  count: number;
}
export interface CheckinDoc {         // events/{eventId}/checkins/{uid}
  uid: string;
  name: string;
  scannedAt: Timestamp;
  scannedBy: string;
}
/** A check-in an exec took back. */
export interface UndoneCheckinDoc extends CheckinDoc {  // events/{eventId}/undoneCheckins/{uid}_{scannedAt in ms}
  undoneBy: string;
  undoneAt: Timestamp;
}
export interface PartnerDoc {         // partners/{partnerId}
  name: string;
  discount: string;
  category: string;
  address: string | null;
  url: string | null;
  hidden: boolean;
  sortOrder: number;
}
