# ACAC Membership App: Design

Date: 2026-11-26 · Status: draft, waiting for approval

## Why

The Asian Canadian Association Carleton (ACAC) sells $10 memberships. Today a member pays an exec in cash or by
e-transfer and gets a plastic card. They show it at partner stores for a discount, and at ACAC events to pay the
member price. Cards get lost or destroyed, and once in a while people share them.

This app replaces the plastic card with one on the member's phone. It launches for real in January 2027 (winter
term) for about 150 members. Stack: **React Native + Firebase**, so the same code can ship to the app stores later.

## Goals

1. A digital card that a cashier can trust with a two-second glance, the same way they trust the plastic one.
2. Sign-up at a busy booth in about a minute, on any phone, with nothing to install.
3. Execs mark a member as paid (cash or e-transfer) from their phone.
4. At events, execs scan cards to give the member price and record attendance. Non-members are counted.
5. A list of partner businesses and their discounts.

## Non-goals

- **No in-app payments.** Money still changes hands in person or by e-transfer.
- **No App Store or Google Play release for January.** The same code can ship there later if the club wants.
- **The app never turns anyone away.** Events are open to everyone; membership only means a lower price.
- **No names for non-members.** A headcount is enough.
- **Stores don't scan.** Cashiers only look at the card.

## Anti-goals (a failure even if everything technically works)

- The booth line moves slower than it does with plastic cards.
- A screenshot or a forwarded copy of a card passes a glance.
- A member can make themselves active, or swap in a friend's photo.
- A card won't open at a door with weak Wi-Fi.
- The app dies when the person who built it graduates.

## Approaches considered

| | What it is | Trade-off |
|---|---|---|
| A | React Native app in the App Store and Google Play | Fully native, but every student must install it at the booth; $99 USD/year to Apple under one person's name; Apple review risk over the holidays |
| B | Plain website that works like an app + Firebase | Fastest booth sign-up, free, instant updates; a rewrite if the club later wants store apps |
| **C (chosen)** | **React Native (Expo), launched as a website in January** | B's no-install booth, with store apps possible later from the same code. Costs a few extra days making camera features work in the browser |

Chosen: C. This was Claude's recommendation; Jesthan agreed and asked for the write-up.

## Who uses it

- **Member:** has a card, sees partners.
- **Exec:** everything a member can do, plus marking payments, approving photos, running the door scanner, and
  editing partners and events. Execs can promote other members to exec, so control passes on as the exec team
  changes. The first exec is set up by hand.

## How it works

### Sign-up at the booth

1. A sign on the table has a QR code. The student scans it with their phone camera and the app opens in the
   browser.
2. They create an account with any email address and a password, type their name, and take a selfie for their
   card. A Carleton email is not required; the exec checking them in person is the real gate.
3. Their screen shows **Pending payment** and a QR code.
4. They pay cash. The exec scans the student's QR code, checks the selfie against the face in front of them, and
   taps **Paid · cash**.
5. The student's card turns active on their phone within a few seconds.

E-transfer payers do steps 1–3 at home. An exec finds them by name, matches the e-transfer, and taps
**Paid · e-transfer**. The exec approves the selfie at the same time.

### Members who already paid for 2026–27

About 150 people already paid this year and hold plastic cards. The club has a list of them. Before launch, an
exec imports that list (name and email) into the app. When someone on the list signs up with a matching email, they
are marked **Paid · imported** for 2026–27 automatically. Their selfie still waits for an exec to approve it, and
until then their card shows **Photo pending**.

If someone's sign-up email doesn't match the list, an exec finds them in the imported list and links the two by
hand. (Claude's call: a fallback, since emails on a paper-era list will sometimes be wrong or out of date.)

The format of the list, such as a spreadsheet exported as CSV, is to be confirmed with the club.

### Add to Home Screen

The app suggests "Add to Home Screen" afterwards so the card opens like an app next time. That's optional.

### The card

What a cashier sees:

```
┌───────────────────────────┐
│  ACAC  ·  2026–27         │  ← shimmering frame, always moving
│  ┌──────┐  Jesthan Pham   │
│  │photo │  ● ACTIVE       │
│  └──────┘  14:32:07       │  ← ticking clock
│        [ QR code ]        │  ← only for execs
└───────────────────────────┘
```

- **Photo and name** say whose card it is.
- **ACTIVE and the year**, large, say it's valid. An expired or pending card looks clearly different (greyed out,
  no shimmer, "Not active").
- **A ticking clock and a shimmering frame** prove it's live. A screenshot is frozen and looks wrong.
- The clock uses the server's time, not the phone's, so changing the phone's clock doesn't help.
- **Weak Wi-Fi:** the app keeps the member's last known card on the phone and keeps it moving offline. It
  refreshes the status whenever it's online.

### Paying and renewing

- A membership covers one school year, **Sept 1 to Aug 31**.
- To renew, the member pays again and an exec marks them paid for the new year. Same account, same card.
- Every payment records who marked it, when, and how they were paid (cash or e-transfer), so the treasurer can
  reconcile.
- Only execs can mark payments. A member cannot make themselves active through the app or by calling the database
  directly.

### Photos

- A member's selfie is approved when an exec marks them paid.
- After that, a member can submit a new photo, but the card keeps the old one until an exec approves it. This stops
  someone swapping in a friend's face.

### Event check-in

- An exec creates an event (name and date) and opens the scanner on their phone.
- **Member's card scanned:** a big green screen with their photo, name, and "Member price". They're added to
  the event's attendance list.
- **Pending or expired card:** an amber screen saying "Not a member: regular price". Nobody is turned away.
- **Same card scanned twice at one event:** a warning showing when it was first scanned. This catches a phone
  being passed back.
- **Non-member:** the exec taps **+1 non-member** and the headcount goes up.
- After the event, execs can see each event's member list, member count, and non-member count.
- Several execs can scan at once at the same event.

### Partners

- A list of partner businesses: name, discount, and address or link, grouped by category.
- Execs add, edit, and hide partners from the app.

## Technical decisions

- **Expo (React Native) + TypeScript**, built for the web and hosted on Firebase Hosting. The code stays ready
  for iOS and Android builds later.
- **Firebase Authentication** with email and password.
- **Firestore** for members, payments, events, check-ins, and partners. Firestore security rules enforce that
  only execs can mark payments, approve photos, change roles, or edit events and partners.
- **Cloud Storage for Firebase** for photos. New projects need the pay-as-you-go plan for Storage, so a card must be
  on file. At this size, it should cost nothing.
- **The QR code holds the member's ID.** The proof is the exec looking at the photo the scanner pulls from
  the database, not anything secret in the code itself. A copied QR code still shows the real owner's face.
- **Ownership:** the Firebase project lives in Jesthan's own Google account for now, with the payment card on file
  there. Before Jesthan leaves the club, ownership moves to a club account or the next exec. Firebase allows adding
  owners and transferring the project.
- **Email:** any email can sign up. There is no domain restriction.

## Left to the builder

- Visual design and colours. Follow the existing ACAC 2026–27 card (`~/Downloads/ACAC Membership Card (2026-27).png`)
  for branding.
- Library choices, including the browser QR scanner and camera capture.
- Exact screen layouts beyond the sketches above.
- Data model details, as long as the rules above hold.

## Timeline

About five weeks, with December exams and holidays in between:

1. Accounts, sign-up with selfie, the card.
2. Exec tools: marking payments, approving photos, promoting execs, importing the 2026–27 member list.
3. Event scanner, attendance, non-member headcount.
4. Partners, Add to Home Screen, offline card.
5. Exec test run on real phones and campus Wi-Fi, then launch at the first winter-term booth.
