# ACAC Membership

[![CI](https://github.com/jesthanpham/acac-membership/actions/workflows/ci.yml/badge.svg)](https://github.com/jesthanpham/acac-membership/actions/workflows/ci.yml)

A digital membership card for the Asian Canadians Association Carleton (ACAC), replacing the club's plastic cards for about 150 members. Members show it at partner stores for a discount and at ACAC events to pay the member price.

<p>
  <img src="docs/screenshots/card-active.png" alt="An active membership card with photo, live clock and QR code" width="190">
  <img src="docs/screenshots/members.png" alt="The exec member list with paid status and filters" width="190">
  <img src="docs/screenshots/member-photo-approval.png" alt="Approving a new photo next to the current one" width="190">
  <img src="docs/screenshots/scan-result.png" alt="The door scanner showing member price" width="190">
</p>

Status: built and tested, launching in January 2027 (winter term). A pre-launch build is online, but I haven't tested it on real phones yet. What's left is in the [launch checklist](docs/LAUNCH.md).

It's a web app, made with Expo (React Native) and exported as a website, so a student scans a QR code at the booth and signs up in the browser with nothing to install. An app store version would need more work: the native scanner is untested, and the offline card, service worker and install prompt only exist on the web.

There are three roles:

- Member: sign up, show the card, browse partner discounts, send a new photo.
- Exec: everything a member can do, plus the booth and the door: mark payments (cash or e-transfer) and undo the ones they recorded, match people to the paid list, approve or reject photos, and scan cards.
- Owner: everything an exec can do, plus run the club's side: add and remove execs, import the paid list, export payments, undo any payment, and edit events and partners. There can be more than one. An owner can only be set by hand in the Firebase console.

## What the card shows

| Card says | Meaning |
|---|---|
| Active | Paid for this year, and an exec approved the photo |
| Paid, "Photo not approved yet. Show photo ID." | Paid, but the card alone doesn't prove who this is |
| Not paid yet | No payment on record, or it was undone |
| Expired | Paid for an earlier year only |
| Out of date | Offline too long to trust. Go online to refresh it |

## What stops a fake card

At a store, a cashier only glances at the card. The ticking clock gives away a still screenshot, but a screen recording or a fake page would pass. They're a deterrent, not proof.

What actually enforces membership:

- The door scanner reads the member's record and photo from the database, whatever their screen says. The QR code only holds the member's ID, so a copied code still brings up the real owner's face.
- Only execs can record a payment. The database rules check this, not just the app.
- The rules only save a check-in for a member who has paid for this year.
- A new photo waits until an exec approves it, next to the current one. The card keeps the old photo until then.
- A second scan of the same card at one event shows when it was first scanned.

Online, the clock uses server time and checks it again each time the app comes back to the front, so changing the phone's clock doesn't help. Offline, the card says when it was last checked. It stops showing Active after 7 days offline, or if the phone's clock is set back to before that last check.

## Payments and the paid list

At the booth, a student signs up and their card says Not paid yet. They pay, an exec scans the card, checks the photo against their face and taps Mark paid: cash or Mark paid: e-transfer. The card changes on their phone without a reload. A photo can also be added after sign-up.

About 150 people paid for 2026-27 before the app existed. An owner imports that list as a CSV. When someone on it signs up with the same email and confirms it, the `claimImportedMembership` Cloud Function (code that runs on Firebase's servers) marks them paid. An exec still has to approve their photo.

If they signed up with another email, an exec can match them to their entry by hand (Match to paid list). The exec has to check their ID against the name on the list first, and the payment records that they did. The app also shows execs whether an account's email is confirmed, since anyone can sign up with someone else's address.

A membership covers one school year (Sept 1 to Aug 31, Toronto time). Undo payment (your own, or any for an owner) keeps the record, marked as voided with who undid it. Marking that person paid again for the same year replaces it. Export payments, for owners, saves one year as a CSV for the treasurer, including undone payments and people on the imported list who haven't signed up.

## At the door

An owner creates the event, and an exec opens its scanner on their phone:

- Green "Member price", with their photo. Attendance is saved. It clears itself 1.5 seconds after the photo shows.
- Amber "Photo didn't load. Check ID." if the photo fails or takes more than 4 seconds. Attendance is saved, and the screen waits for a tap.
- Amber "Paid, no approved photo. Check ID." Attendance is saved.
- "Already checked in at 7:42 pm" for a repeat scan.
- "Not paid: regular price". Nobody is turned away.

Execs can also check someone in by name, undo a mistaken check-in on the event page (the undo is logged), and count non-members with +1 and −1 (no names). Several execs can scan the same event at once.

Campus doors often have bad signal, so the app is a PWA (a website that can be added to the home screen and open offline). It keeps the last checked card and photo on the phone. The scanner itself needs a connection. When a new version is out, an "Update ready" bar offers a reload.

## Stack

- Expo Router (React Native) and TypeScript, exported for the web
- Firebase: Authentication (email and password), Firestore, Cloud Storage for photos, and 4 Cloud Functions (`functions/src/index.ts`)
- Security rules in [`firestore.rules`](firestore.rules) and [`storage.rules`](storage.rules)
- Jest and React Native Testing Library, plus `@firebase/rules-unit-testing` against the Firebase emulators

```mermaid
flowchart TB
  subgraph phone["Member's or exec's phone (not trusted)"]
    sw["Service worker<br/>saved app files"]
    app["Web app<br/>Expo Router"]
    snap[("Offline snapshot<br/>localStorage")]
  end

  subgraph firebase["Firebase (trusted)"]
    hosting["Hosting"]
    auth["Authentication"]
    time["getServerTime<br/>Cloud Function"]
    claim["claimImportedMembership<br/>Cloud Function"]
    confirmed["isEmailConfirmed<br/>Cloud Function"]
    report["reportFailure<br/>Cloud Function"]
    errors["Error Reporting<br/>emails me"]
    fsrules{{"firestore.rules"}}
    strules{{"storage.rules"}}
    db[("Firestore")]
    photos[("Cloud Storage<br/>photos")]
  end

  sw -->|opens the app offline| app
  sw -->|downloads app files| hosting
  app <-->|last card| snap
  app -->|sign up, sign in| auth
  app -->|asks for the time| time
  app -->|"sign-in token: am I on the paid list?"| claim
  app -->|"exec: is this email confirmed?"| confirmed --> auth
  app -->|"what failed, with no personal data"| report --> errors
  app -->|reads and writes| fsrules --> db
  app -->|"photos: upload, read, delete"| strules --> photos
  strules -.->|exec or owner?| db
  claim -->|Admin SDK, skips the rules| db
```

The app hides exec screens from members, but only for convenience: anyone can call Firebase without the app, so the rules check every Firestore and Storage request. `claimImportedMembership` skips the rules, so it does its own check: the email in the caller's sign-in token must be confirmed and on this year's list. The offline copy only changes what its own phone shows. An edited one could fool a cashier, but not the door scanner.

## Run it locally

You need Node 22 or 24 and Java 21 or newer (for the Firebase emulators). No Firebase project is needed.

```bash
npm install && npm --prefix functions install
npm --prefix functions run build
npx firebase emulators:start --only auth,firestore,storage,functions --project demo-acac
```

In a second terminal, fill the emulators with demo accounts (a paid member, an unpaid member with a photo waiting, an exec and an owner). The emails and password are at the top of `scripts/seed-emulators.mjs`.

```bash
node scripts/seed-emulators.mjs
```

Then start the app at http://localhost:8081:

```bash
EXPO_PUBLIC_USE_EMULATORS=1 npx expo start --web --port 8081
```

Emulator data disappears when the emulators stop, so run the seed script again after restarting them.

## Tests

```bash
npm test             # unit and screen tests
npm run test:rules   # security rules, Cloud Functions and the scripts (delete-member, orphan-photos, seed), against the Firebase emulators
npm run test:e2e     # the built app in a real browser (Chromium), on the emulators
npm run typecheck
npm run lint
```

The browser tests need Chromium once: `npx playwright install chromium`. They cover sign-up, marking paid and undoing it, the offline card, roles, door check-in by name, the non-member count and the list import. `npm run screenshots` retakes the images above.

CI runs all five on every pull request and every push to `main`, and checks that the web app builds with its offline files. It has no secrets and doesn't deploy.

The emulator tests attack the rules directly, not through the app: members marking themselves paid, promoting themselves, approving their own photo, editing someone else's profile, and so on.

## Layout

```
app/(auth)/      welcome, sign in, join, password reset
app/(setup)/     finish setting up, after an interrupted sign-up
app/(member)/    the card, partners, change photo
app/(exec)/      members, payments, photos, events and door scanner, import, partners
src/card/        the card, the server clock, the offline copy
src/pwa/         updates, install prompt, service worker
src/report/      failure reports: what they say, and sending them
src/domain/      pure logic: membership year, QR format, check-in outcomes, CSV
src/data/        Firestore and Storage reads and writes
functions/       Cloud Functions: server time, claiming an imported membership, whether an email is confirmed, failure reports
scripts/         seed and build helpers, plus three I run by hand: delete-member, orphan-photos and read-stack
tests/           screen tests (tests/app), rules, functions and script tests (tests/rules, tests/functions, tests/scripts)
docs/            design doc, launch checklist, data inventory
```

More in `docs/`: the [design doc](docs/design.md) (goals, non-goals, threats), [what data is stored](docs/DATA.md) (who can read it, how a member is deleted, open decisions), the [launch checklist](docs/LAUNCH.md) and a [note for partner shops](docs/PARTNERS.md).
