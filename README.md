# ACAC Membership

[![CI](https://github.com/jesthanpham/acac-membership/actions/workflows/ci.yml/badge.svg)](https://github.com/jesthanpham/acac-membership/actions/workflows/ci.yml)

A digital membership card for the Asian Canadians Association Carleton (ACAC), replacing the club's plastic cards for about 150 members. Members show it at partner stores for a discount and at ACAC events to pay the member price. It has to pass a two-second look from a cashier, and a screenshot of someone else's card must not pass.

Status: built and tested, launching in January 2027 (winter term). A pre-launch build is online, but it hasn't been tested on real phones yet. [`docs/LAUNCH.md`](docs/LAUNCH.md) is the launch checklist.

It's an Expo (React Native) app exported as a website, so a student scans a QR code at the booth and signs up in the browser with nothing to install. The same code can be built for the App Store and Google Play later.

Members sign up, take a selfie, show a live card and browse partner discounts. Execs can do all of that, plus mark payments (cash or e-transfer), approve photos, scan cards at the door, import the paid list, edit events and partners, and promote other members to exec.

## How the card resists faking

- Screenshots: the card shows a ticking clock and a shimmering frame. A screenshot is frozen, so it looks wrong at a glance.
- Changing the phone's clock: the clock uses server time. The `getServerTime` Cloud Function returns it, and the app works out the offset from the round-trip midpoint (`src/domain/clock.ts`).
- Self-activation: only execs can create membership records, and Firestore rules check that `markedBy` is the exec making the change.
- A friend's photo: a new photo stays pending and the card keeps the old one until an exec approves it. Rules stop members from writing `photoPath` themselves.
- Copied QR codes: the code only holds the member's ID, and the scanner pulls the photo from the database, so a copy still shows the real owner's face.
- Passing a phone back at the door: check-ins are keyed by member, so a second scan at the same event shows when that card was first scanned.
- Self-promotion: execs can change other people's roles but never their own, and members can't touch `role` at all.

## Booth sign-up and the paid list

A student scans the QR code on the table, creates an account and takes a selfie. Their card shows Pending payment with a QR code. After they pay, an exec scans the code, checks the selfie against their face and taps Paid · cash or Paid · e-transfer. The card goes active on their phone within seconds.

About 150 people paid for 2026-27 before the app existed. An exec imports that list as a CSV. When someone on it signs up with the same, verified email, the `claimImportedMembership` Cloud Function activates them in a transaction. Their selfie still waits for an exec's approval.

A membership covers one school year (Sept 1 to Aug 31, Toronto time). Every cash or e-transfer payment records who marked it, when, and how it was paid, so the treasurer can reconcile. On the Members screen, Export payments downloads this year's payments as a CSV (name, email, method, when paid in Toronto time, who recorded it, membership year). A paid member with no user record stays in the file, marked in its Note column. Someone on the imported list who hasn't signed up yet is not in it.

## At the door

An exec opens an event's scanner on their phone. Members get a green Member price screen with their photo, and their attendance is recorded. Pending or expired cards get an amber "Not a member: regular price" screen; nobody is turned away. Non-members are counted with a +1 non-member button, without names. Several execs can scan the same event at once.

Campus doors often have bad signal, so the app is a PWA with a service worker (Workbox). It saves the last verified card, its photo and the clock offset on the phone. If the network is down, the card still opens and keeps moving, then refreshes its status when the phone is back online.

## Stack

- Expo Router (React Native) and TypeScript, exported for the web
- Firebase: Authentication (email and password), Firestore, Cloud Storage for photos, and 2 Cloud Functions (`functions/src/index.ts`)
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
    fsrules{{"firestore.rules"}}
    strules{{"storage.rules"}}
    db[("Firestore")]
    photos[("Cloud Storage<br/>photos")]
  end

  sw -->|opens the app offline| app
  sw -->|downloads app files| hosting
  app <-->|last card| snap
  app -->|sign up, sign in| auth
  app -->|server clock| time
  app -->|ID token| claim
  app -->|reads and writes| fsrules --> db
  app -->|photo uploads and reads| strules --> photos
  strules -.->|is this an exec?| db
  claim -->|Admin SDK, skips the rules| db
```

The trust boundary is the edge of the phone. The app hides exec screens from members, but that is only for convenience: anyone can call Firebase without the app, so the rules check every Firestore and Storage request. `claimImportedMembership` skips the rules, so it does its own check: the email in the caller's ID token must be verified and on this year's imported list. The offline snapshot only changes what its own phone shows. An edited one could fool a cashier's glance, but the door scanner reads the member's record from Firestore.

## Run it locally

You need Node 22 and Java 21 or newer (for the Firebase emulators). No Firebase project is needed.

```bash
npm install && npm --prefix functions install
npm --prefix functions run build
npx firebase emulators:start --only auth,firestore,storage,functions --project demo-acac
```

In a second terminal, fill the emulators with demo accounts (a member, a pending member and an exec; the password is at the top of the script):

```bash
NODE_PATH=functions/node_modules node scripts/seed-emulators.mjs
```

Then start the app at http://localhost:8081:

```bash
EXPO_PUBLIC_USE_EMULATORS=1 npx expo start --web --port 8081
```

Emulator data disappears when the emulators stop, so run the seed script again after restarting them.

## Tests

```bash
npm test             # unit and screen tests
npm run test:rules   # security rules, Cloud Functions and the delete-member script, against the Firebase emulators
npm run typecheck
npm run lint
```

CI runs all four on every pull request and every push to `main`, and builds the web app. It has no secrets and doesn't deploy.

The emulator suite attacks the rules directly, not through the app: members marking themselves paid, promoting themselves, approving their own photo, editing another user's profile, and so on.

## Layout

```
app/(auth)/      sign in, sign up, password reset
app/(member)/    the card, partners, new photo
app/(exec)/      members, payments, photo approval, events and door scanner, import, partners
src/card/        the card, the server clock, the offline snapshot
src/domain/      pure logic: membership year, QR format, check-in rules, CSV parsing
src/data/        Firestore and Storage reads and writes
functions/       Cloud Functions: server time, claiming an imported membership
scripts/         seed and build helpers, plus the owner's by-hand scripts delete-member and orphan-photos
tests/           screen tests (tests/app), rules, functions and script tests (tests/rules, tests/functions, tests/scripts)
docs/            design doc, launch checklist, data inventory
```

More in `docs/`: the [design spec](docs/design.md) (goals, non-goals and the threats above), [what data is stored](docs/DATA.md) (who can read each store, how a member is deleted, copies on phones, open questions for the owner), and the [launch checklist](docs/LAUNCH.md) (Firebase project, deploy, first exec, importing the list, booth rehearsal, real-phone test).
