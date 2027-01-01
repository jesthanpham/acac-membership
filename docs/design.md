# ACAC Membership App: Design

Written 2026-11-26. Status: built.

## Why

The Asian Canadians Association Carleton (ACAC) sells $10 memberships. Today a member pays an exec in cash or by
e-transfer and gets a plastic card. They show it at partner stores for a discount, and at ACAC events to pay the
member price. Cards get lost or destroyed, and once in a while people share them.

This app replaces the plastic card with one on the member's phone. It launches in January 2027 (winter term) for
about 150 members. It's a web app built with React Native and Firebase.

## Goals

1. A digital card a cashier can read in a two-second glance, like the plastic one.
2. Sign-up at a busy booth in about a minute, on any phone, with nothing to install.
3. Execs mark a member as paid (cash or e-transfer) from their phone.
4. At events, execs scan cards to give the member price and record attendance. Non-members are counted.
5. A list of partner businesses and their discounts.

## Non-goals

- No in-app payments. Money still changes hands in person or by e-transfer.
- No App Store or Google Play release. The native scanner is untested, and the offline card and install prompt only
  work on the web, so that would be a project of its own.
- No proof against a determined faker at a store. A cashier only looks, so a screen recording or a copycat web page
  can pass. The scanner at events is the real check.
- The app never turns anyone away. Events are open to everyone; membership only means a lower price.
- No names for non-members. A headcount is enough.
- Stores don't scan. Cashiers only look at the card.

## Anti-goals (a failure even if everything technically works)

- The booth line moves slower than it does with plastic cards.
- A plain screenshot of a card passes a glance.
- A member can make themselves active, or swap in a friend's photo.
- A card won't open at a door with weak Wi-Fi.
- The app dies when the person who built it graduates.

## Approaches considered

- A: React Native app in the App Store and Google Play. Fully native, but every student must install it at the booth, it costs $99 USD a year to Apple under one person's name, and Apple review is a risk over the holidays.
- B: A plain website that works like an app, plus Firebase. Fastest booth sign-up, free, instant updates, but a rewrite if the club later wants store apps.
- C (chosen): React Native (Expo), launched as a website in January. B's no-install booth, and most of the code could be reused for store apps. The camera, offline and install parts are web-only and would need native versions.

## Who uses it

- Member: has a card, sees partners.
- Exec: everything a member can do, plus the booth and the door: marking payments and undoing their own, matching
  people to the paid list, approving photos, and running the door scanner.
- Owner: everything an exec can do, plus adding and removing execs, importing the paid list, exporting payments,
  undoing any payment, and editing events and partners. There can be more than one. Nobody can make an owner from the
  app, and nobody can change their own role. I set the first owner by hand.

## Threats

| Someone tries to | What happens |
|---|---|
| Show a screenshot at a store | The clock is frozen, which looks wrong. This only deters: a screen recording or a fake page passes a glance. |
| Show any of those at an event | The scanner reads the member's record and photo from the database, so the screen doesn't matter. |
| Copy someone's QR code | It only holds a member ID. The scanner shows the real owner's face. |
| Mark themselves paid or make themselves exec | The database rules refuse it, in the app or outside it. |
| Swap in a friend's photo or name | A new photo waits for an exec. The name locks once a photo is approved or a payment is recorded. |
| Pass a phone back at the door | The second scan shows when the card was first used. |
| Change the phone's clock | Online, the card uses server time, as long as the clock function answers; until it does, it uses the difference saved last time, or the phone's own time if there is none. Offline, it stops showing Active if the clock is set back to before its last check. |
| Stay offline after a payment is undone | The card stops showing Active after 7 days offline. Until then it says when it was last checked. |
| Edit the offline copy on their own phone | It can fool a glance. It can't fool the scanner. |
| Misuse an exec account | Each payment names who recorded it, and an undone one names who undid it, also after a new payment replaces it. An exec can only undo payments they recorded. Everything else that changes the club's records (roles, names, the paid list, events, partners, deletes) needs an owner. |

## How it works

### Sign-up at the booth

1. A sign on the table has a QR code. The student scans it with their phone camera and the app opens in the
   browser.
2. They create an account with any email address and a password, type their name, and take a selfie for their
   card (or add one later). A Carleton email is not required; the exec checking them in person is the real gate.
3. Their card shows Not paid yet and a QR code.
4. They pay cash. The exec scans the student's QR code, checks the selfie against the face in front of them, and
   taps Mark paid: cash.
5. The card turns active on their phone without a reload.

E-transfer payers do steps 1–3 at home. An exec finds them by name, matches the e-transfer, and taps
Mark paid: e-transfer. Marking someone paid also approves the photo that is waiting.

### Members who already paid for 2026–27

About 150 people already paid this year and hold plastic cards. The club has a list of them. Before launch, an
owner imports that list (name and email) into the app. When someone on the list signs up with that email and
confirms it, they are marked paid for 2026–27 automatically. Their selfie still waits for an exec, and until then
their card says Paid and asks for photo ID.

If someone's sign-up email doesn't match the list, an exec finds them in the imported list and links the two by
hand. This is a fallback, since emails on a paper-era list will sometimes be wrong or out of date.

The list is a CSV with a name and an email column. Exports from Google Forms, Sheets or Excel work.

### Add to Home Screen

The app suggests "Add to Home Screen" afterwards so the card opens like an app next time. That's optional.

### The card

What a cashier sees:

```
┌────────────────────────────────┐
│ (seal) ACAC                    │  ← forest green band
│        Asian Canadians Assoc…  │
├────────────────────────────────┤
│ ┌───────┐  Benz Pham            │
│ │       │  Member no.     0142 │
│ │ photo │  Year        2026–27 │
│ └───────┘  Valid   Aug 31, 2027│
├────────────────────────────────┤
│ ✓ Active   14:32:07 Ottawa time│  ← status bar with a ticking clock
├────────────────────────────────┤
│          [ QR code ]           │  ← only execs scan it
│        Scan at the door        │
└────────────────────────────────┘
```

It is laid out like a student ID or a licence, because shop staff already know how to check one. The ticking clock is
the only thing that moves.

- Active: paid, photo approved. The only card with a solid green bar.
- Paid, "Photo not approved yet. Show photo ID.": pale amber bar.
- Not paid yet: pale amber bar, no member number yet, and "Starts when paid" where the last day would be.
- Expired: dark grey bar, with the last year they paid for. Out of date: white bar with dark lines.
- Every state has an icon and words, so nobody has to rely on colour.
- No approved photo: a plain grey head and shoulders, the same for everyone.
- Weak Wi-Fi: the phone keeps the last checked card and says "Offline. Last checked" with the time. After 7 days it
  says Out of date. It refreshes when the phone is back online.

### How the rest looks

The other screens follow the card: white ground, thin lines, nearly square corners, no shadows, and the phone's own
font. Only the card screen has a pale grey-green ground, so the card stands out. Dark green is for the main button,
links and the band at the top. Green, amber and red only ever mean a status. Photos are upright, like on an ID. In the
member list each status is an icon and a word in its own column, so an exec can read down it to see who still owes.

### Paying and renewing

- A membership covers one school year, Sept 1 to Aug 31.
- To renew, the member pays again and an exec marks them paid for the new year. Same account, same card.
- Every payment records who marked it, when, and how they were paid (cash or e-transfer), so the treasurer can
  reconcile.
- A mistake is undone, and the record stays, marked as voided with who undid it and when. Marking the same person
  paid again for that year replaces it.
- Only execs can mark payments. A member cannot make themselves active through the app or by calling the database
  directly.

### Photos

- A waiting photo is approved when an exec marks the member paid, or on its own. Execs see the current and new
  photo side by side, and can reject the new one.
- After that, a member can submit a new photo, but the card keeps the old one until an exec approves it. This stops
  someone swapping in a friend's face.

### Event check-in

- An owner creates an event (name and date). Execs open its scanner on their phones.
- Paid member: the screen turns green with a big check, "Member price", their photo and name, and when they were
  checked in. They're added to the event's attendance list.
- Paid, but no approved photo: an amber screen saying to check ID. They're added to the list too.
- Not paid or expired: "Not paid: regular price". Nobody is turned away.
- Same card scanned twice at one event: a warning showing when it was first scanned. This catches a phone
  being passed back.
- Non-member: the exec taps +1 non-member and the headcount goes up. −1 fixes a mistake.
- After the event, execs can see each event's member list, member count, and non-member count.
- Several execs can scan at once at the same event.
- No signal: the scanner can't check anyone, so the exec looks at the card instead.

### Partners

- A list of partner businesses: name, discount, and address or link, grouped by category.
- Owners add, edit, and hide partners from the app.

## Technical decisions

- Expo (React Native) + TypeScript, built for the web and hosted on Firebase Hosting.
- Firebase Authentication with email and password.
- Firestore for members, payments, events, check-ins, and partners. Firestore security rules enforce that
  only execs and owners can mark payments, approve photos and check people in, and only owners can change roles, import
  the paid list, or edit events and partners.
- Cloud Storage for Firebase for photos. New projects need the pay-as-you-go plan for Storage, so a card must be
  on file. At this size, it should cost nothing.
- The QR code holds the member's ID. The proof is the exec looking at the photo the scanner pulls from
  the database, not anything secret in the code itself. A copied QR code still shows the real owner's face.
- Ownership: the Firebase project is in my own Google account for now, with my payment card on file. Before I leave
  the club, it moves to a club account or the next exec. Firebase allows adding owners and transferring the project.
- Email: any email can sign up. There is no domain restriction.
