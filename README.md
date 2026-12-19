# ACAC Membership

[![CI](https://github.com/jesthanpham/acac-membership/actions/workflows/ci.yml/badge.svg)](https://github.com/jesthanpham/acac-membership/actions/workflows/ci.yml)

**A digital membership card for the Asian Canadian Association Carleton (ACAC).** It replaces the club's plastic
cards for about 150 members.

**Status:** built and tested, launching in January 2027 (winter term). It isn't deployed yet and hasn't been
tested on real phones. [`docs/LAUNCH.md`](docs/LAUNCH.md) is the checklist for both.

Members show the card at partner stores for a discount and at ACAC events to pay the member price. The card has to
pass a two-second look from a cashier, and a screenshot of someone else's card must not pass.

## What it does

| Who | What they can do |
|---|---|
| **Member** | Signs up at a booth from a QR code (nothing to install), takes a selfie, shows a live card, browses partner discounts |
| **Exec** | Everything a member can do, plus marking payments (cash or e-transfer), approving photos, scanning cards at the door, importing the paid list, editing events and partners, and promoting other members to exec |

It's an Expo (React Native) app exported as a website, so a student scans a QR code at the booth and signs up in the
browser. The same code can be built for the App Store and Google Play later.

## How the card resists faking

| Threat | Defence |
|---|---|
| A screenshot of an active card | The card shows a ticking clock and a shimmering frame. A screenshot is frozen, so it looks wrong at a glance. |
| Changing the phone's clock | The clock uses the server's time. A Cloud Function (`getServerTime`) returns it, and the app works out the offset from the round-trip midpoint (`src/domain/clock.ts`). |
| A member making themselves active | Only execs can create membership records. Firestore rules check that `markedBy` is the exec making the change. |
| Swapping in a friend's photo | A new photo stays *pending*, and the card keeps the old one until an exec approves it. Rules stop members from writing `photoPath` themselves. |
| Copying someone's QR code | The QR code only holds the member's ID. The scanner pulls the photo from the database, so a copied code still shows the real owner's face. |
| Passing a phone back at the door | Check-ins are keyed by member, so a second scan at the same event shows when that card was first scanned. |
| Promoting yourself to exec | Execs can change other people's roles but never their own. Members can't touch `role` at all. |

## Booth sign-up and the paid list

1. A student scans the QR code on the table, creates an account and takes a selfie. Their card shows
   **Pending payment** with a QR code.
2. They pay. An exec scans their code, checks the selfie against their face and taps **Paid · cash** or
   **Paid · e-transfer**. The card goes active on their phone within seconds.

About 150 people paid for 2026–27 before the app existed. An exec imports that list as a CSV. When someone on it
signs up with the same, verified email, the `claimImportedMembership` Cloud Function activates them in a
transaction. Their selfie still waits for an exec's approval.

A membership covers one school year (Sept 1 to Aug 31, Toronto time). Every payment records who marked it, when, and
how it was paid, so the treasurer can reconcile.

On the Members screen, an exec taps **Export payments** to download this year's payments as a CSV: name, email, method,
when it was paid (Toronto time), who recorded it, and the membership year. A paid member with no user record stays in
the file, marked in its Note column. A member who has not signed up yet is on the imported list but not in this file.

## At the door

An exec opens an event's scanner on their phone. Members get a green **Member price** screen with their photo, and
their attendance is recorded. Pending or expired cards get an amber **Not a member: regular price** screen; nobody is turned
away. Non-members are counted with a **+1 non-member** button, without names. Several execs can scan the same event
at once.

## Weak Wi-Fi

Campus doors often have bad signal. The app is a PWA with a service worker (Workbox), and it saves the last verified
card, its photo and the clock offset on the phone. If the network is down, the card still opens and keeps moving,
then refreshes its status when the phone is back online.

## Stack

- **Expo Router (React Native) + TypeScript**, exported for the web
- **Firebase:** Authentication (email and password), Firestore, Cloud Storage for photos, and 2 Cloud Functions
  (`functions/src/index.ts`)
- **Security rules:** [`firestore.rules`](firestore.rules), [`storage.rules`](storage.rules)
- **Tests:** Jest and React Native Testing Library, plus `@firebase/rules-unit-testing` against the Firebase
  emulators

## Architecture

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

The trust boundary is the edge of the phone. The app hides exec screens from members, but that is only for
convenience: anyone can call Firebase without the app, so the rules check every Firestore and Storage request.
`claimImportedMembership` skips the rules, so it does its own check: the email in the caller's ID token must be
verified and on this year's imported list. The snapshot only changes what its own phone
shows: an edited one could fool a cashier's glance, but the door scanner reads the member's record from Firestore.

## Tests

```bash
npm test             # unit and screen tests
npm run test:rules   # security rules, Cloud Functions and the delete-member script, against the Firebase emulators
npm run typecheck
npm run lint
```

CI runs all four on every pull request and every push to `main`, and builds the web app. It has no secrets and
doesn't deploy.

The emulator suite tries to break the rules directly, not through the app: members marking themselves paid, editing
another user's profile, approving their own photo, reading events, promoting themselves, or saving a name that
isn't a short string (which would break the exec screens' member lists).

## Run it locally

You need Node 22 and Java (for the Firebase emulators). No Firebase project is needed.

```bash
npm install && npm --prefix functions install
npm --prefix functions run build
npx firebase emulators:start --only auth,firestore,storage,functions --project demo-acac
```

In a second terminal, fill the emulators with demo accounts (a member, a pending member and an exec; the password
is at the top of the script):

```bash
NODE_PATH=functions/node_modules node scripts/seed-emulators.mjs
```

Then start the app at http://localhost:8081:

```bash
EXPO_PUBLIC_USE_EMULATORS=1 npx expo start --web --port 8081
```

Emulator data disappears when the emulators stop. Run the seed script again after restarting them.

## Project layout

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

## Design docs

- [Design spec](docs/design.md): goals, non-goals and the threats
  above
- [What data is stored](docs/DATA.md): each store, who can read it, how a member is deleted, copies on phones, and
  open questions for the owner
- [Launch checklist](docs/LAUNCH.md): creating the Firebase project, deploying, the first exec, importing the list,
  a booth rehearsal and a real-phone test
