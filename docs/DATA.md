# ACAC Membership App: What Data Is Stored

What the code does today, for me and the execs. It isn't a privacy notice and makes no legal claims. Things I still
have to decide are at the end.

Nothing is deleted on a schedule. "By hand" below means someone has to do it.

"Exec" means exec or owner. An owner can do everything an exec can, plus what is marked owner only. "The rules" are
[`firestore.rules`](../firestore.rules) and [`storage.rules`](../storage.rules), which check every request.

## Stores

| Store | Personal data | Who can read it | Who can delete it |
|---|---|---|---|
| Firebase Authentication | Email, password (stored as a hash by Google), user id (uid), sign-in times | Me, in the Firebase console | By hand, in the console or with the script below. A failed sign-up removes its own new account. |
| Firestore `users/{uid}` | Name, `searchName` (the name in lowercase), email, role, paths of the approved and waiting photo, created time, and a member number (`memberNo`) given at the first payment and never reused | The member, and execs | By hand. The rules let nobody delete it. |
| Cloud Storage `photos/{uid}/{number}.jpg` | The selfie, a 480 x 480 JPEG. One new file per photo sent. | The member, and execs | Execs, except the approved photo, which only an owner can delete. Rejecting a photo deletes it. Members can't, not even their own. |
| Firestore `photoUploads/{uid}` | How many photos the member has sent, and when the last one was. It limits uploads. | The member | By hand. The rules let nobody delete it. |
| Firestore `memberships/{year}_{uid}` | uid, year, payment method, time, uid and name of the exec who recorded it, whether their ID was checked (`idChecked`) or the match was carried over from last year (`carriedOver`), and if it was undone, when and by whom (uid) | The member for their own, and execs | By hand. The rules let nobody delete it. |
| Firestore `importedMembers/{email}` | Name and email of everyone on the paid list, including people who never sign up. The uid that claimed it, the exec who imported or matched it (`importedBy`), and earlier years' name and claimant (`previousYears`). | Execs | Owner only |
| Firestore `counters/members` | The next member number and the uid of the last person numbered | Execs | Nobody |
| Firestore `events/{id}/checkins/{uid}` | uid, a copy of the member's name, scan time, uid of the exec who scanned. This is an attendance record. | Execs | Execs, one at a time, by undoing it on the event page, which keeps a log entry (next row). Owners without one. Deleting an event in the app deletes its check-ins. |
| Firestore `events/{id}/undoneCheckins/{uid}_{scan time in ms}` | An undone check-in: uid, a copy of the member's name, scan time, uid of the exec who scanned, uid of the exec who undid it, and when. No screen shows it. | Execs | Owner only, and only as part of deleting the event. Deleting an event in the app deletes them. |
| Firestore `events/{id}` | Event name, date, uid of the exec who made it. Events made before the non-member count moved also keep the old number, which nothing changes any more. | Execs | Owner only |
| Firestore `events/{id}/counts/nonMembers` | Number of non-members (no names) | Execs | Owner only, and only as part of deleting the event. Deleting an event in the app deletes it. |
| Firestore `partners/{id}` | None (business names and discounts) | Everyone signed in for visible ones, owners for all | Owner only. The app only hides them. |

Some data goes to places I don't control. If App Check is on, Google's reCAPTCHA runs in the app and gets technical
details about the phone and browser, and the sign-up and sign-in screens say so. Google keeps request logs for the
project, with the IP address and browser of each call. The Cloud Functions add only the failure reports below. Firebase
sends the verification and password emails, and the app keeps no copy.

The member's QR code is the text `acac:m:` plus their uid.

The app reads photos under the rules, signed in. It doesn't make download links, which would work for anyone who has
them.

## Who can write

The rules check the shape of every write, not only who sends it.

- `users`: people create their own as a member with no approved photo. They can change their waiting photo, and their
  name until a photo is approved or a payment is recorded. An exec's own name is locked from
  the start. Execs can approve or reject someone else's waiting photo; only an owner can fix a name or clear an approved
  photo. Nobody can pick a photo for someone else. Only an owner can make a member an exec or turn an exec back into a member. Nobody can change
  their own role or make an owner.
- `memberships`: execs only, under their own uid and name (or no name) and the server's time, for the year going on now (an owner:
  one that starts this calendar year or last). A payment can't be edited, only undone (`voidedAt`, `voidedBy`), by the
  exec who recorded it or an owner. An undone one can be replaced by a new payment
  on the same record, which keeps the undone one in a `previous` list so the export still shows it. An `imported` payment
  an exec records also needs `idChecked` (Match to paid list: the exec ticked that the person's ID shows the name on the
  list entry) or `carriedOver` (an owner's import repeating last year's match). The rules only see the field, so an exec writing
  to the database directly could set it without looking. The `claimImportedMembership` function also writes here, for
  people on the paid list who confirmed their email, with neither field.
- Whether an account has confirmed its email is not stored in Firestore. Execs ask the `isEmailConfirmed` function, which
  reads Firebase Authentication and answers yes only if the confirmed address is the one on their `users` record.
- `importedMembers`: owners. Execs can only match an entry in the same write as the payment it stands for, or free it in
  the same write that undoes that payment. Every write records who made it in `importedBy`. An entry can't go straight
  from one member to another.
- `events`: owners make and edit them, execs count non-members and check people in. After an event is made only its name and date can change. The non-member count is in its own
  document, so that counting someone doesn't hold up a check-in; it is a whole number, 0 or more. Check-ins are written
  once by the exec who scanned and never edited. The rules only take one for a member who has a profile under that name
  and a payment for this membership year that wasn't undone. An exec can undo one: the rules only take the delete
  together with a new log entry that copies it, under their own uid and the server's time, and only take such an entry
  together with that delete. Nobody can edit an entry. Owners can delete a check-in with no entry, which deleting an
  event needs.
- A phone still running the old app can't undo, and its +1 and −1 show an error. If an owner deletes an event from one,
  its log entries and its non-member count stay behind.
- `partners`: owners. Links must be web addresses.
- Photos: members add JPEGs under 2 MB to their own folder. Nobody can overwrite a file. Each account can send 20, then
  one a day. The app counts each photo in `photoUploads` first, and the photo rules only take the one just counted.
  Someone can still get around this by making more accounts.

## Deleting a member

I run `scripts/delete-member.mjs` by hand. It isn't deployed or part of the app. It uses the Admin SDK (Google's server
tools), which skips the rules, so it needs Owner access to the Google project.

```
# see what it would do (changes nothing)
node scripts/delete-member.mjs someone@example.com --project <project id>
# really delete
node scripts/delete-member.mjs someone@example.com --project <project id> --delete
```

- Needs Node 22 or 24, `npm --prefix functions ci`, and `gcloud auth application-default login` for the real project.
- Takes an email or a uid. An email that matches two accounts is refused. `--delete` asks you to type the uid.
- An exec or owner is refused unless you add `--allow-exec`.
- If it stops half way, run the same command again. At the end it checks that everything is gone.

It deletes:

- The sign-in account and `users/{uid}`.
- Every file under `photos/{uid}/`, old ones included, and their `photoUploads/{uid}` count.
- Their check-ins, so those events list one fewer name.
- Log entries of their undone check-ins, which hold their name.
- The paid-list entry with their email, unless another account claimed it, or this account never confirmed that email
  and never claimed the entry. Anyone can sign up with someone else's email, so that entry is kept and listed for you to
  check.

It keeps, and lists where it can:

- Payments in `memberships`, unless you add `--delete-memberships`. They hold the member's uid, not their name. The export
  shows them as `(no user record)`.
- Paid-list entries under a different email that were matched to them, now or in an earlier year.
- Their uid on things they did as an exec (`markedBy`, `voidedBy`, `importedBy`, `scannedBy`, `undoneBy`). The script clears their **name**
  from payments they recorded (`markedByName`) and prints how many it cleared.

It can't reach backups, Google's logs, or copies on phones. A sign-in token already on a phone can keep working for up to
an hour, so run the script again by uid an hour later to catch anything written in that time.

Someone from the paid list who is deleted and joins again isn't activated until an owner imports them again.

## Failure reports

When something fails on a phone, the app sends a short report to the `reportFailure` Cloud Function, which writes it to
the project's Google Cloud log. Google's Error Reporting reads that log and emails me about new problems. No other
company gets it.

- **In a report:** a fixed label for the place in the code (`doorCheckIn`), the kind of error, the error text with
  anything quoted, any email, address, id and long number removed, which lines of code were running, the screen with ids
  removed (`/members/[id]`), the time, and the browser's name and version.
- **Not in it:** names, emails, member ids, photos, QR codes, or anything typed. The function doesn't log who called it.
  Google's own request log can still tie a report to an IP address, as with every other call.
- **Not reported:** a wrong password and other slips the screen explains, and anything while the phone is offline.
- **How long:** as long as the project keeps its logs. Google's default is 30 days.

Code: `src/report/` on the phone, `functions/src/failureReport.ts` on the server.

## Leftover photos

Rejecting a photo deletes it. These leave a file behind: a sign-up that fails after the upload, sending another photo
before the first is reviewed, and approving a new photo over an old one. A failed sign-up can also leave a
`photoUploads` count, which holds a uid and a time but no name.

`scripts/orphan-photos.mjs` lists photo files that no `users` record points at:

```
node scripts/orphan-photos.mjs --project <project id>
node scripts/orphan-photos.mjs --project <project id> --delete
```

It skips files newer than 24 hours (`--min-age-hours`), so a sign-up in progress is safe.

## Copies on phones

- **Card copy** (`localStorage`, key `acac.card.v1`): name, member number, status, year, QR text, clock offset, whether they are
  an exec or owner, when it was last checked, and the approved photo with its path. It lets the card open offline. After 7 days without a check the card
  says Out of date, but the copy stays until they sign out in the app or clear the site's data.
- **Sign-in session**: kept in the browser by Firebase until they sign out.
- **App files**: the service worker saves the app's own files, no member data.
- **Small settings**: when the install hint was dismissed, whether the scanner is muted, and the time of the last
  automatic reload.
- **Failure reports not sent yet** (`localStorage`, key `acac.failures.v1`): at most 10, removed once sent. Same contents as
  above.
- **Owners' phones and laptops**: the payments CSV they export (names, emails, methods) and the list they import.

## Open decisions

1. How long do I keep the data of someone who stops renewing? Today it stays until I delete it.
2. How long do payment records stay after a member is deleted? I need to ask the treasurer.
3. How long do I keep people on the paid list who never sign up?
4. How long is attendance kept, and should old events keep a count but drop the names?
5. Sign-up now has a two-line notice above the Join button (what is stored, who sees it, how to get it deleted). The
   wording is my draft: do the execs agree with it, and does the club need more than that?
6. Who can ask for a deletion, how do we check it's really them, and who runs the script after I leave?
7. When a member is deleted, what happens to paid-list entries matched to them under another email?
8. Who runs `orphan-photos.mjs`, and how often?
9. Are Firestore backups or Storage soft-delete on in the real project, and how long do Google's logs last? This repo sets
   up neither, so I have to look in the console. Deleted data could still be recoverable there.
10. If an account is deleted, should the app clear the card copy on that phone? Today it doesn't.
11. What may owners do with exported lists on their own devices?
