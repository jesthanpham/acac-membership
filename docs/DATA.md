# ACAC Membership App: What Data Is Stored

Facts about the code as it is now, for the project owner and execs. It is not a privacy notice and makes no legal
claims. Open questions are at the end, under "To decide before launch".

Nothing in the app deletes anything on a schedule. Where a row says "until deleted by hand", it means exactly that.

## Stores

| Store | Personal data | Who can read it | How long it is kept today |
|---|---|---|---|
| Firebase Authentication | Email, password (stored as a hash by Google), user id (uid), sign-in times | The owner in the Firebase console. Not readable through the app or the rules. | Until deleted by hand |
| Firestore `users/{uid}` | Name, `searchName` (the name lowercased), email, role, paths of the approved and pending photo, created time | The member, and every exec (`firestore.rules` line 49) | Until deleted by hand |
| Cloud Storage `photos/{uid}/{time}.jpg` | The selfie (480 x 480 JPEG). One new file per photo submitted. Files are never overwritten or removed by the app. | The member, and every exec (`storage.rules` lines 5 to 7) | Until deleted by hand |
| Firestore `memberships/{year}_{uid}` | uid, year, payment method, uid of the exec who recorded it, time. No name or email. | The member for their own, and every exec (`firestore.rules` line 79) | Until deleted by hand |
| Firestore `importedMembers/{email}` | Name and email of everyone on the paid list, including people who never sign up. The uid that claimed it. After a renewal, last year's name and claimant under `previousYears`. | Execs only (`firestore.rules` line 95) | Until deleted by hand |
| Firestore `events/{id}/checkins/{uid}` | uid, a copy of the member's name taken at scan time, scan time, uid of the scanning exec. This is an attendance record. | Execs only (`firestore.rules` lines 100 to 101) | Until deleted by hand |
| Firestore `events/{id}` | Event name, date, uid of the exec who created it, count of non-members (a number, no names) | Execs only (`firestore.rules` line 99) | Until deleted by hand |
| Firestore `partners/{id}` | None (business names and discounts) | Signed-in members for visible ones, execs for all | Until deleted by hand |
| Cloud Functions | The two functions read the caller's uid and verified email from the sign-in token. They write no logs of their own (`functions/src/index.ts` has no logging calls). Google keeps its own request logs for the project. | The owner in the Google Cloud console | Google's log settings, not checked for this project |
| Emails | Firebase sends the verification and password-reset emails from Google's service. The app keeps no copy. | Google, and the recipient | Not controlled by the app |

Other places a uid appears, without a name: `memberships.markedBy`, `events.createdBy`, `checkins.scannedBy`, and
`importedMembers.claimedBy`. The member's QR code is the text `acac:m:` plus the uid (`src/domain/qr.ts`).

A photo download link made with `getDownloadURL` (`src/data/photos.ts`) contains an access token. Whoever holds
that link can fetch that one file without signing in, until the file is deleted or the token is revoked in the
console. The rules above do not apply to such a link.

## Who can delete (as the rules are written)

- `users`: nobody from the app. There is no delete rule. Members and execs can only edit fields (`firestore.rules` lines 61 to 75).
- `memberships`: nobody from the app. Execs can create; there is no update or delete rule.
- `importedMembers`, `events`, `events/*/checkins` and `partners`: every exec, because the rule is `allow write`, which includes delete. The app has no screen that does this, but an exec calling Firebase directly could.
- Storage photos: nobody from the app. The rule allows `create` only.
- Authentication users: the owner, in the console or with the Admin SDK. A failed sign-up removes its own new Auth user from the app (`createAccount` in `src/data/users.ts`).

Deleting a member is therefore done by the owner with the Admin SDK, which skips the rules.

## Deleting a member

`scripts/delete-member.mjs` (run by hand by someone with Owner access; it is not deployed, not part of the app and
not part of the Cloud Functions). It is a dry run unless `--delete` is given, and `--delete` asks you to type the
member's uid.

```
# see what it would do (changes nothing)
node scripts/delete-member.mjs someone@example.com --project <project id>
# really delete
node scripts/delete-member.mjs someone@example.com --project <project id> --delete
```

- Needs Node 22 and `npm --prefix functions ci` first (it uses `firebase-admin` from `functions/`).
- Takes a uid or an email, and always needs `--project`. Rehearse on the emulators with `--project demo-acac` first.
- Real projects use `gcloud auth application-default login` credentials. It does not read `.firebaserc` or use `firebase login`.
- An email that matches more than one account is refused, and nothing is changed.
- An exec is refused unless `--allow-exec` is added.
- Order: disable sign-in and revoke sessions; photo files; check-in name copies; the member's `importedMembers` entry; `users/{uid}`; memberships (only with `--delete-memberships`); the Auth user last. Every step skips what is already gone, so a run that stopped half way is finished by running the same command again. It looks again at the end and says whether anything is left.

What it deletes:

- The Auth user.
- `users/{uid}`.
- Every file under `photos/{uid}/`, including old and unreferenced ones.
- Every `events/*/checkins` record for that uid (the name copy). The event's attendance list then has one fewer name.
- The `importedMembers` entry whose email is the member's (their Auth or `users` email), with its `previousYears`.

What it keeps, and says so in its output:

- Payment records in `memberships`, unless `--delete-memberships` is given. These hold a uid, not a name.
- `importedMembers` entries that point at the member's uid under a different email (an exec linked them by hand), or that name them in `previousYears`. These are listed for the owner to check, because the entry may belong to someone else.
- uids in `markedBy`, `createdBy` and `scannedBy` on other records.
- A photo path in `users/{uid}` that points outside `photos/{uid}/` (the rules do not allow this).

What it cannot reach: backups and Google's logs, link tokens already handed out (deleted files stop working), and
copies on devices (below).

After deletion, "Export payments" shows a kept payment as `(no user record)`. An imported member who is deleted and
later signs up again is not activated until an exec imports the list again.

## Orphaned photos

The app uploads the selfie before it writes `users/{uid}` (`writeProfile` in `src/data/users.ts`), so a sign-up that
fails after the upload leaves a file with no record. Submitting a new photo, and approving one, also leave the
earlier file behind. Nothing removes these.

`scripts/orphan-photos.mjs` lists every file under `photos/` that no `users` record names as `photoPath` or
`pendingPhotoPath`. It is a dry run unless `--delete` is given, then asks you to type the number of files.

```
node scripts/orphan-photos.mjs --project <project id>
node scripts/orphan-photos.mjs --project <project id> --delete
```

- Files younger than `--min-age-hours` (24 by default) are skipped, so a sign-up in progress is never hit.
- Paths that are not `photos/{uid}/{file}` are listed and never deleted.
- Just before each delete it reads the owner's record again and leaves the file if it has become referenced.

## Copies on devices

- **Card snapshot.** `localStorage` key `acac.card.v1` on the member's phone (`src/card/cardSnapshot.ts`): name, status, year, QR text (with the uid), clock offset, whether they are an exec, and the approved photo itself as a data URL. It is what lets the card open offline. It is removed when the member signs out in the app (`signOutNow`). If their account is deleted from the server while they are signed in, nothing removes it until they sign out or clear the site's data. Not tested.
- **Sign-in session.** The Firebase Auth SDK keeps its session in the browser by default; the app does not change that. The delete script disables the account and revokes its refresh tokens first, then deletes it. Revoking stops new tokens, but a sign-in token already issued is not checked against the account by the security rules and can stay usable for up to an hour (Firebase's documented token lifetime). In that hour a person who was just deleted could still write their own `users/{uid}` record or a photo. Running the delete script again an hour later (by uid) removes anything written in that time.
- **Firestore offline cache.** `src/firebase.ts` uses `getFirestore` with its defaults, which on the web is a memory cache only. Nothing is written to the device by it.
- **Service worker.** `workbox-config.js` precaches the app's own files only. It says Firebase traffic is not cached.
- **Other.** `acac.a2hs.dismissedAt` holds a time, no personal data. An exec's phone also holds whatever they save: the exported payments CSV (names, emails, payment methods) and the CSV they import. The browser's own HTTP cache for photos was not checked.

## To decide before launch

1. Keep payment records after a member is deleted? The script keeps them unless told otherwise. Does the treasurer need them for their books, and for how long?
2. When does a member's data get deleted without being asked (for example, a year or two after they stop renewing)? Today: never, unless someone runs the script.
3. People on the imported list who never sign up: their name and email stay in `importedMembers`. Keep for how long?
4. Entries linked to a member under a different email, and `previousYears` mentions: delete with the member, or keep?
5. Check-in records: delete the name copy (what the script does), or keep attendance counts with the name removed?
6. Who may ask for a deletion, how the club checks it is really that person, and who runs the script. Only an Owner with Google Cloud access can (see step 14 of `docs/LAUNCH.md` for when Jesthan leaves).
7. How often to run `orphan-photos.mjs`, and who. Or change the app to clean up after itself, which this doc does not do.
8. Backups and recovery: this repo configures none. In the console of the real project, check whether Firestore point-in-time recovery or scheduled backups are on, and the Storage bucket's soft-delete or versioning setting. Deleted data may still be recoverable there for a while.
9. Execs can delete `importedMembers`, events, check-ins and partners directly (`allow write`). Is that wanted, or should the rules be narrowed to create and update? (This change was not made; the rules are untouched.)
10. A deleted member's phone keeps its card snapshot until they sign out. Acceptable, or should the app clear it when it finds the account is gone?
11. Execs hold the full list of members' names, emails and photos on their own phones and exports. Is there a rule about what they may do with it?
12. A Google log retention setting for the real project, and who can see the logs.
