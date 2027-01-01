# ACAC Membership App: Launch Checklist

For me and the club's execs. Ticked steps are done. Do the rest in order.

Names used below: the Firebase project is `acacapp-47347` and the site is `https://acacapp-47347.web.app`.

## 0. Set up a computer

Do this once on any computer that will build or deploy the app.

1. Install **Node 22 or 24** (`node --version` should print `v22.x` or `v24.x`). On 24, installing the functions warns
   that they want Node 22. That is fine: 22 is what they run on at Google.
2. In the repo folder:
   ```
   npm install
   npm --prefix functions install
   npx firebase login
   ```
   If `firebase` isn't found later in this file, type `npx firebase` instead.
3. Copy `.env.example` to `.env` and fill in the six `EXPO_PUBLIC_FIREBASE_*` values from Firebase console >
   Project settings > Your apps. Leave `EXPO_PUBLIC_USE_EMULATORS=0`. Never commit `.env`.
4. Check the tools work: `npm test` should pass.

Never run `firebase use prod`. It would point the emulators and tests at the real project. Deploy commands pass
`--project prod` instead.

## 1. Firebase project

- [x] Project created, with its id in `.firebaserc` as `prod`. `default` stays `demo-acac`, so tests never touch it.
- [x] Web app added and `.env` filled in on my computer.
- [x] Storage and Hosting are on.
- [ ] Check in the console: **Blaze (pay-as-you-go)** plan, which Cloud Functions need.
- [ ] Check in Google Cloud Billing: a **$5 budget alert**. It only sends an email. It doesn't stop spending.
- [ ] Check in the console: Authentication (Email/Password) is on, and Firestore is in `northamerica-northeast2`
      (Toronto).
- [ ] Authentication > **Templates**: set the sender name to `ACAC` for Email address verification and Password
      reset. Sign up once with a real `cmail.carleton.ca` address and make sure the email lands **in the inbox, not
      spam**. People on the paid list only turn active after they click that link.

If the project, region or address ever changes:

- The Content-Security-Policy in `firebase.json` (the list of servers the page may talk to) names this project's
  functions address, `northamerica-northeast2-acacapp-47347.cloudfunctions.net`. Edit it for another project or
  region, or the clock and the paid-list check stop working.
- The region is also set in `src/firebase.ts` and `functions/src/index.ts`.
- For a custom domain, add it to `cors.json` (step 2) and to Authentication > Settings > **Authorized domains**.

## 2. Let the site load photos (CORS)

- [x] Done on 2026-12-17 for the two addresses in `cors.json`.

Storage only gives photos to websites on this list. Without it no member photo loads, online or offline. To add an
address, put it in `cors.json`, then run this (needs the Google Cloud SDK, signed in with `gcloud auth login`):

```
gcloud storage buckets update gs://acacapp-47347.firebasestorage.app --cors-file=cors.json
gcloud storage buckets describe gs://acacapp-47347.firebasestorage.app --format="default(cors_config)"
```

## 3. App Check

App Check makes Firebase refuse requests that don't come from the real app, so nobody can use the database or photo
storage with a script of their own. It uses reCAPTCHA in the background, and members never get a puzzle. The app is
ready for it, but it stays off until the steps below are done. The order matters: **Enforce** comes last, because it
locks out everyone whose app doesn't send App Check tokens yet.

Before deploying:

- [ ] Google Cloud console, project `acacapp-47347` > search for **reCAPTCHA** (Google now calls the page Fraud
      Defense) > create a key. Type: **Web**. Domains: `acacapp-47347.web.app` and `acacapp-47347.firebaseapp.com`.
      Leave the checkbox challenge off. Copy the key's ID.
- [ ] Firebase console > **Security > App Check > Apps**: register the web app with **reCAPTCHA Enterprise** and that
      key. Don't press Enforce anywhere yet.
- [ ] Put the key in `.env` as `EXPO_PUBLIC_RECAPTCHA_SITE_KEY`. It isn't a secret. Then build and deploy (step 4).

After deploying:

- [ ] Open the site, sign in and send a photo. Do the same on the test phones at the rehearsal.
- [ ] App Check > look at the numbers for **Firestore** and **Storage**. Go on only when nearly all requests are
      verified. Old copies of the app count as unverified until they are closed and opened again.
- [ ] Press **Enforce** for Firestore, then for Storage. It can take 15 minutes. Then test the app again.

If people get locked out, turn enforcement off again on the same page.

- Leave **Authentication** alone. App Check for it is still a preview, and I haven't checked that the links in the
  confirmation and password emails keep working. Someone could still make accounts with a script, but those accounts
  can't reach the database or photos.
- The Cloud Functions aren't covered by the console. To enforce it there too, add `enforceAppCheck: true` to `OPTIONS`
  in `functions/src/index.ts` and deploy, after the steps above. `reportFailure` stays off on purpose, so a problem with
  App Check itself can still be reported.
- Once it's enforced, a phone or network that blocks Google's reCAPTCHA can't load anything new from the app.
- The first 10,000 checks a month are free. An open app makes about one an hour.
- Without the key, App Check is off and the app works as before.

## 4. Deploy

An older pre-launch build is online. Deploy only when everything above is ticked (in step 3, the part before deploying) and `npm test` and
`npm run test:rules` pass.

```
npm run build:web
npx firebase deploy --project prod --only firestore:rules,storage,functions,hosting
```

- **Deploy all four together.** The new rules refuse payments, imports and photos from older versions of the app. The old rules
  refuse payments from the new one and don't know what an owner is.
- **Close the old app once.** Any phone that opened the old build keeps it until every tab and the home-screen app
  are fully closed and opened again. After that, new versions show an "Update ready" bar.
- **Pick a time with no booth or event.** Until a phone is closed and reopened, the old app can't match anyone to the
  paid list, import the list if it repeats last year's matches, or record any payment (cash too) over an undone one: it
  says they aren't allowed to. Its **+1** and **−1** show an error too, and it doesn't show the new non-member count.
  Have every exec fully close and reopen the app right after the deploy.
- **Delete events only from the new app.** An event deleted from an old copy leaves its non-member count and its log of
  undone check-ins behind.
- `build:web` stops and names the setting if one of the six `EXPO_PUBLIC_FIREBASE_*` values is missing from `.env`.
- Don't skip `build:web`. It also makes the offline service worker (`dist/sw.js`). The functions are compiled by the
  deploy itself.
- It may ask to give Cloud Storage a role so the photo rules can read Firestore. Answer **yes**, or nobody can
  send a photo and execs can't see members' photos.
- There are no Firestore indexes to create. If a screen's error has a "create index" link, open it and click Create.

Then check the site (copy a real file name from `dist/_expo/static/js/web/`):

```
curl -I https://acacapp-47347.web.app/
curl -I https://acacapp-47347.web.app/sw.js
curl -I https://acacapp-47347.web.app/_expo/static/js/web/<some-file>.js
curl -I https://acacapp-47347.web.app/_expo/static/js/web/x.js
```

- [ ] The first three say `cache-control: no-cache`, so phones pick up new versions.
- [ ] They also have a `content-security-policy` line.
- [ ] The last one says `404`.

## 5. Set the first owner by hand

Nobody can become an owner from the app, so the first one is set in the console.

1. That person signs up in the app first.
2. Firebase console > Authentication > Users: copy their **User UID**.
3. Firestore > `users` > the document named with that UID.
4. Change the field `role` from `member` to `owner` (a string, all lowercase). Don't add a second `role` field.
5. The owner tabs (Card, Members, Events, More) show up in their app. If not, reload it. Execs get the same without More.

The owner then makes execs in the app: Members > open the person > **Make exec**. Only an owner can add or
remove execs. Set a second owner the same way as the first, so one lost login isn't a lockout.

## 6. Import the 2026–27 list

1. Export the list as a CSV with a name and an email column, for example:
   ```
   name,email
   Ann Lee,ann@example.com
   ```
   Take out anyone who hasn't paid first. The app doesn't read a "Paid" column: everyone on the list counts as paid.
2. As an owner, More > **Import list**. Pick **This year**, choose the file or paste the list, check the preview and the skipped
   lines, then Import. If a line says **Unclosed quote**, everything after it was not read: fix the file and load it
   again. Importing twice is safe.
3. People on the list turn active once they join with that same email **and confirm it** from the email they get. Their
   card says Paid until an exec approves their photo.
4. If someone joined with a different email, open them in Members and tap **Match to paid list**. Check their ID against
   the name on the list, not the name on their account, and tick the box. If the app says **Email not confirmed**, that
   account may be using someone else's email.

## 7. Booth rehearsal

Do this once before the real booth day, at the booth spot, on campus Wi-Fi, with two execs and two test phones.

1. Make a QR code for the site address, print it large with "Scan to join ACAC", and test it with two phones.
2. As an owner, make a test event: execs can't. Then sign up on a test phone from the sign and time it. If Wi-Fi is bad it gives up after about 30 to 40 seconds and
   says so. Note where the signal is good.
3. Run the real-phone test below.
4. Delete the test people with `scripts/delete-member.mjs` and `--delete-memberships` (see [`DATA.md`](DATA.md)).
   Delete the test event in the app as an owner.
5. **Import the list again** (step 6). If a test account used a real email from the list and confirmed it, deleting
   that account also deleted the person's entry. Importing twice is safe and puts it back.
6. Test payments used up the first member numbers, and deleting the accounts doesn't give them back. To start real
   members at 1: Firestore > `counters` > `members`, set `next` to one more than the highest number a real account
   still holds. Delete the document only if no account has a `memberNo` at all, or two people get the same number.

- [ ] A few days before the booth day: Firebase console > Authentication > Settings, find the **sign-up quota**, and
      schedule a temporary increase for that day. Firebase allows **100 new accounts an hour from one internet address**, and everyone on the campus Wi-Fi
      may share one. If people still hit the limit, the app tells them to switch to mobile data.
- [ ] Send each partner shop the [note for partner shops](PARTNERS.md), with a contact email filled in.

## 8. Real-phone test

Not done yet. Use the live site. Phones only allow the camera and offline mode over HTTPS, so a laptop's local address
won't work. A preview channel (`npx firebase hosting:channel:deploy rehearsal --project prod`) works too, but it uses
the real data, and photos won't load on it until its address is in `cors.json` (step 2).

Do the whole list twice on an iPhone: once in Safari, once from the home-screen icon. Then once on Android (Chrome).

Joining:

- [ ] Join with a selfie. The card says **Not paid yet**.
- [ ] Join without a photo, then add one from **Change photo**.
- [ ] Join with an email on the paid list and click the link in the email. The card turns to **Paid** by itself, then
      **Active** once an exec approves the photo.

Paying:

- [ ] Members > **Scan card**, scan the member, tap **Mark paid: cash** and confirm. Their card turns **Active** without
      a reload, with the photo on it.
- [ ] Find someone by name and use **Mark paid: e-transfer**.
- [ ] **Undo payment**. Their card goes back to **Not paid yet**.
- [ ] Send a new photo. The card keeps the old one until an exec taps **Approve photo**.

Door:

- [ ] Events > New event > **Start scanning**. The camera starts and reads a card at arm's length, in the door's light.
- [ ] Paid member: green **Member price** with their photo, and a beep. iPhones stay silent when the ring switch is off.
- [ ] Paid, no approved photo: amber, **Check ID**.
- [ ] Paid member on a very slow connection: after 4 seconds the screen turns amber, **Photo didn't load. Check ID.**, and
      stays until you tap.
- [ ] The same card again after 10 seconds: **Already checked in at …**
- [ ] On the event page, tap **Undo** next to that person and confirm. They leave the list. Scan them again: green, not
      **Already checked in**.
- [ ] Not paid: **Not paid: regular price**. A random QR code: **Not an ACAC card**.
- [ ] **Check in by name**, **+1 non-member** and **−1** each work once per tap.
- [ ] Leave the scanner. The camera light turns off.
- [ ] While scanning, take a phone call or open the camera app, then come back. The scanner shows a live picture again,
      or an error with Retry. A frozen picture is a bug: note the phone and browser.
- [ ] Tap **+1 non-member** five times quickly. The count goes up by five, on the event page too.

Offline and updates:

- [ ] Open the card online, close the app, turn on airplane mode, open it again. The card, photo and QR show, with
      "Offline. Last checked …".
- [ ] Deploy a small change. The phone shows **Update ready**, and Reload brings in the new version.
- [ ] As an owner, Members > **Export payments** from the home-screen app. The CSV saves or opens.
- [ ] iPhone: Share > Add to Home Screen. Android: **Install** under the card. It opens full screen from the icon.

### Get an email when the app fails

Do this once, after the first deploy that has the `reportFailure` function. Without it, reports are saved but nobody is
told.

1. Google Cloud console > Monitoring > Alerting > **Edit notification channels** > Email > **Add new**: your address.
2. Google Cloud console > **Error Reporting** (pick project `acacapp-47347`) > **Configure notifications**: tick that
   address and save.

- [ ] Send a test report. This should show up in Error Reporting within a few minutes, and as an email:
      ```
      curl -X POST https://northamerica-northeast2-acacapp-47347.cloudfunctions.net/reportFailure \
        -H 'Content-Type: application/json' \
        -d '{"data":{"where":"testReport","kind":"Error","message":"","stack":"","screen":"/","at":"2027-01-01T00:00:00.000Z"}}'
      ```

You get one email the first time a problem appears, not one per person. Mark it **Resolved** in Error Reporting once it's
fixed, and you hear again if it comes back. The first word of a report without code lines (`doorCheckIn`) is a label:
search the repo for it. For a crash, paste its lines into `npm run read-stack` on the computer that deployed, and it shows
the real file and line. What a report holds is in [`DATA.md`](DATA.md).

## 9. Fixing a payment mistake

The exec who recorded the payment, or any owner, opens the person in Members and taps **Undo payment**, then marks the right person paid, or picks the right
method. The undone payment stays in the export, marked as voided, even if the same person is marked paid again for
that year.

If an exec matched the **wrong person** to a name on the paid list, Undo payment also frees that name, so the right
person can be matched straight away. An undone payment never comes back on its own: an exec has to mark the person
paid or match them again.

## 10. At the door

- **If the signal drops**, look at the card instead of scanning: the photo matches the face, it says **Active** with the
  right year, and the clock is ticking. This catches a plain screenshot, not a screen recording. People let in this way
  aren't on the attendance list.
- Tell members to **Add to Home Screen**. Safari may clear a website's saved data after about 7 days without a visit,
  and then the card can't open offline.

## 11. Next season (September 2027)

- The membership year changes on September 1, Toronto time. Everyone's card then says **Expired** until they renew.
- Import the 2027–28 list with **Next year** picked before September 1, or **This year** after it. Loading it early
  leaves two groups on the 2026–27 list: people who paid for 2026–27 but haven't signed up yet, and people an exec
  matched by hand. The import summary lists them. Import the list again after September 1 to move them over.
- Returning members turn active when they open the app after September 1. People matched by hand last year are matched
  again by the import.
- Old payments and last year's list details are kept.

## 12. Removing a member's data

See [`DATA.md`](DATA.md). Settle its open decisions before the booth day. The scripts are dry runs until you add
`--delete`.

## 13. Before I leave the club

- [ ] Firebase console > Project settings > Users and permissions: add the next owner (a club account) as **Owner**.
      Remove me only after they accept.
- [ ] Set their `role` to `owner` in the app too (step 5). These are two separate things.
- [ ] Move the billing account and the $5 alert to the club.
- [ ] Hand over this repo and the `.env` values.
