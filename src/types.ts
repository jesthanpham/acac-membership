import type { Timestamp } from 'firebase/firestore';

export type Role = 'member' | 'exec';
export type PaymentMethod = 'cash' | 'etransfer' | 'imported';

export interface UserDoc {            // users/{uid}
  name: string;
  searchName: string;                 // name lowercased, for exec search
  email: string;                      // lowercased
  role: Role;
  photoPath: string | null;           // approved photo, shown on the card
  pendingPhotoPath: string | null;    // awaiting exec approval
  createdAt: Timestamp;
}
export interface MembershipDoc {      // memberships/{year}_{uid}
  uid: string;
  year: string;                       // "2026-27"
  method: PaymentMethod;
  markedBy: string | null;            // exec uid; null for imported
  paidAt: Timestamp;
}
export interface ImportedMemberDoc {  // importedMembers/{email}
  name: string;
  email: string;
  year: string;
  claimedBy: string | null;
}
export interface EventDoc {           // events/{eventId}
  name: string;
  date: string;                       // "YYYY-MM-DD"
  createdBy: string;
  nonMemberCount: number;
}
export interface CheckinDoc {         // events/{eventId}/checkins/{uid}
  uid: string;
  name: string;
  scannedAt: Timestamp;
  scannedBy: string;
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
