# ACAC Membership App: Launch Checklist

For club execs. Steps already finished are marked done. Do the rest in order.
**Do not run any deploy command until Jesthan says so.**

## 0. First-time setup on a computer

Do this once on any computer that will build or deploy the app.

1. Install **Node 22** (the Cloud Functions runtime is Node 22; `node --version` should print `v22.x`).
2. In the repo folder:
   ```
   npm install
   npm --prefix functions install
   npx firebase login
   ```
   Never run `firebase use prod`: it would point the emulators and tests at the real project too. Deploy commands below pass `--project prod` instead.
   `firebase-tools` comes with `npm install`, so if `firebase` isn't found later in this file, type `npx firebase`
   instead.
3. Copy `.env.example` to `.env` and fill it in (step 2 says where the values come from). Never commit `.env`.
4. Check the tools work: `npm test` should pass.

## 1. Create the real Firebase project (Jesthan's account)

1. Go to the Firebase console and create a project (for example `acac-membership`).
2. Upgrade it to the **Blaze (pay-as-you-go)** plan. Cloud Functions need it.
3. In Google Cloud Billing, add a **$5 budget alert** so nobody gets a surprise bill.
4. Turn on: Authentication (Email/Password), Firestore (region `northamerica-northeast2`, Toronto, production mode),
   Storage, Hosting.
5. Add a **Web app** (Project settings > Your apps) and copy its config values.
6. Authentication > **Templates** > Email address verification: set the sender name to `ACAC` and check the
   wording. Do the same for Password reset. Then sign up once with a real `cmail.carleton.ca` address and make
   sure the verification email arrives **in the inbox, not spam**. Imported members only activate after they
   click that link (step 7), so this email has to get through.
7. Only if you use a custom domain (not `*.web.app`): Authentication > Settings > **Authorized domains** > add it.
   Also add it to `cors.json` (step 3).

## 2. Point the code at it

- `.firebaserc`: the real project id is already there as `"prod": "acacapp-47347"`. `"default"` stays `demo-acac` so the emulators and tests never touch the real project. Every deploy command passes `--project prod`.
- Copy `.env.example` to `.env` and fill in the six `EXPO_PUBLIC_FIREBASE_*` values from the web app.
  Leave `EXPO_PUBLIC_USE_EMULATORS=0`. Never commit `.env`.
- Functions run in `northamerica-northeast2`. The app already expects that.

## 3. Photo CORS (so the card can work offline)

The card downloads the photo once and keeps a copy for offline use. Storage must allow that from the website.

Done on 2026-12-17 for `acacapp-47347`. Redo it only if the site address changes (for example, a custom domain).

1. `cors.json` already lists `https://acacapp-47347.web.app` and `https://acacapp-47347.firebaseapp.com`. Add any custom
   domain there.
2. Run (needs the Google Cloud SDK, signed in with the account that owns the Firebase project; `gcloud auth login`):

```
gcloud storage buckets update gs://acacapp-47347.firebasestorage.app --cors-file=cors.json
```

3. Check it: `gcloud storage buckets describe gs://acacapp-47347.firebasestorage.app --format="default(cors_config)"`

(Older guides use `gsutil cors set`; Google drops `gsutil` from the default install after March 2027.)

The bucket name is `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` in `.env`. Without this the photo still shows online,
but will not appear when the phone is offline.

## 4. Firestore indexes

None to create. Every query in the app uses a single field (event date, check-in time, name or email prefix,
`uid`, `hidden`, `pendingPhotoPath`), and Firestore builds those automatically. If a screen ever shows an error
containing a "create index" link, open the link and click Create.

## 5. Deploy (run only when Jesthan says so)

```
npm run build:web
firebase deploy --project prod --only firestore:rules,storage,functions,hosting
```

- `build:web` also builds the offline service worker (`dist/sw.js`). Do not skip it.
- The deploy compiles the Cloud Functions itself first (`predeploy` in `firebase.json`), so it never ships a
  stale or missing `functions/lib`.
- **First deploy only:** it may ask to grant the Cloud Storage service agent an IAM role so the Storage rules
  can read Firestore (cross-service rules: the photo rules look up whether the viewer is an exec). Answer **yes**.
  Without it, execs can't see other members' photos (when marking paid, or at the door).

After the first deploy, check the caching headers (replace the site address, and copy a real file name from
`dist/_expo/static/js/web/`):

```
curl -I https://YOUR-SITE.web.app/
curl -I https://YOUR-SITE.web.app/sw.js
curl -I https://YOUR-SITE.web.app/_expo/static/js/web/<some-file>.js
```

All three must say `cache-control: no-cache` (so phones pick up new versions); the JavaScript chunk is no longer
marked `immutable`. Also check that a made-up build path returns 404, not the app page:

```
curl -I https://YOUR-SITE.web.app/_expo/static/js/web/x.js
```

That must say `404`.

## 6. Make the first exec by hand

Nobody can make themselves an exec, so the first one is set in the console:

1. Have that person sign up in the app first (so their user record exists).
2. Firebase console > Firestore > `users` > open their document.
3. Find the existing field `role` (it says `member`) and change its value to `exec`. Save. Do not add a second
   `role` field.
4. They sign out and back in. They now see the Members tab and can promote other execs in the app.

## 7. Import the 2026–27 list

1. Make a CSV with headers `name,email` (one person per row), for example:
   ```
   name,email
   Jesthan Pham,jesthan@example.com
   ```
2. As an exec, open Members > Import list, choose the file, check the preview and any skipped lines, then Import.
   If it reports an **Unclosed quote**, that line and everything after it was not read: fix the quote in the file
   and load it again. Importing the same list twice is safe; people already on it are skipped.
3. People on the list become ACTIVE after they sign up (or sign in) with that same email **and confirm it** by
   clicking the link in the verification email. Until then their card says "Check your inbox to confirm your
   email…" with a **Resend email** button. After clicking the link they go back to the app (or reload the page);
   the card turns ACTIVE within a few seconds.
4. If someone signed up with a different email than the one on the list, an exec opens them (Members > search)
   and taps **Link to imported member**.

## 8. Booth rehearsal (campus Wi-Fi)

Do this once, with at least two execs and two test phones, before the real booth day, at the booth spot on the
campus Wi-Fi. Use a preview channel (step 9) or the live site.

1. **Make the booth sign.** Make a QR code that points at the site address (for example
   `https://YOUR-SITE.web.app`) with any QR generator, print it large with "Scan to join ACAC", and test it with
   two different phones' cameras.
2. **Sign up** on a test phone by scanning the sign: name, a real email you can read, password, selfie. Time it.
   The card shows **Pending payment** and **Photo pending**. If Wi-Fi is bad, it gives up after about 30 seconds
   with "No connection. Move closer to the Wi-Fi and try again." Note where at the booth the signal is good.
3. **Cash payment.** Exec phone: Members > **Scan QR**, scan the test phone's card, check the photo matches the
   face, tap **Paid · cash**, then **Confirm**. The test card turns ACTIVE and the selfie appears on it (marking
   paid approves the photo).
4. **E-transfer payment.** Sign up a second test person by opening the site address directly (as someone at home
   would), then on the exec phone search them by name, tap **Paid · e-transfer**, then **Confirm**.
5. **Imported member.** Import a CSV with a third test email (step 7), sign up with that email, click the
   verification link, return to the app: the card turns ACTIVE with no exec action.
6. **Door.** Create an event, tap Start scanning, and run through the door checks in step 9.
7. **Offline.** Put a test phone in airplane mode, close and reopen the app: the card still shows.
8. Delete the test people afterwards (Firebase console: Authentication users, `users` docs, `memberships` docs,
   test photos in Storage, the test `importedMembers` entry and the test event). Or use
   `scripts/delete-member.mjs` for each person, as described in [`DATA.md`](DATA.md); it is a dry run until you add `--delete`.

## 9. Real-phone test checklist

Run these on real phones, on the live site or on a Firebase Hosting **preview channel**. Phones only allow the camera,
the offline service worker and Add to Home Screen over **HTTPS**, so a laptop on the same Wi-Fi (`http://192.168...`)
will not work for these checks.

To make a preview channel (**run only when Jesthan says so**):

```
npm run build:web
firebase hosting:channel:deploy rehearsal --project prod
```

It prints an HTTPS link to open on the phones. (A preview channel uses the real project's data, so the test people
it creates are real; delete them afterwards.) `npm run emulators` on a laptop is for desktop-browser checks only.

- [ ] Sign up at the booth with a selfie. The card shows **Pending payment** and **Photo pending**.
- [ ] An exec scans the member's pending QR and taps **Paid · cash**, then **Confirm**.
- [ ] The member's card turns **ACTIVE** without reloading, and the selfie appears on it (marking paid approved it).
- [ ] A member who changes their photo afterwards keeps the old one until an exec opens them and taps
      **Approve photo**.
- [ ] Imported member: sign up with an email from the imported list, click the link in the verification email,
      go back to the app. The card turns **ACTIVE** by itself.
- [ ] Imported member with a different email: an exec taps **Link to imported member**, picks the list entry and
      confirms. The card turns **ACTIVE**.
- [ ] Door scan: a member shows green **Member price** with their photo. Holding the same phone in front of the
      scanner afterwards does **not** flip to the warning.
- [ ] Door scan: wait 10 seconds after the result disappears, then scan the same card again. It shows the
      red-orange **Already checked in at …** warning.
- [ ] Door scan: a **pending or expired** card shows amber **Not a member: regular price**.
- [ ] Door scan: a QR code that isn't an ACAC card (a poster, a Wi-Fi code) shows **Not an ACAC card** and
      records nothing.
- [ ] Door: tapping **+1 non-member** increases the non-member count by exactly one per tap.
- [ ] Airplane mode: close the app, switch on airplane mode, open it again. The card, photo and QR still show.
- [ ] Leave the scanner screen. The phone's camera light turns **off**.
- [ ] iPhone (Safari): Share > Add to Home Screen. Open from the icon; it opens full screen and the hint is gone.
- [ ] Android (Chrome): tap **Install** under the card (or the browser menu > Install app). Open from the icon.
- [ ] Exec phone: tap the **Members** tab. It opens the members list (not Import list), and each Back button works.

## 10. Fixing a payment mistake

The app never edits or deletes a payment, on purpose: every payment stays on record for the treasurer. If an exec
marked the wrong person paid, or picked cash instead of e-transfer:

1. Tell someone with **Owner** access to the Firebase project (Jesthan for now). Only they fix it, and they tell
   the treasurer what was changed so the records match.
2. Firebase console > Firestore > `memberships` > open the document named `2026-27_<their uid>` (the uid is the
   member's document id in `users`). Check `method` and `markedBy` to be sure it is the wrong one.
3. If `method` is `imported`, first find the list entry it used: Firestore > `importedMembers`, filter on
   `claimedBy` == `<their uid>`, and take the one whose `year` is `2026-27`. (Its email can differ from the one they
   signed up with.) If `method` is `cash` or `etransfer`, skip to step 4.
   - **The entry belongs to someone else** (an exec linked the wrong person): change `claimedBy` to **null** (pick the
     type `null`; do not delete the field or leave an empty string). Deleting only the membership is not enough: the
     right person would stay blocked with "Already linked".
   - **The entry is theirs but they should not be active:** change `claimedBy` to the text `removed`. Otherwise the
     app activates them again the next time they open it.
   - Leave `year` and `previousYears` alone.
4. Back in `memberships`, delete the document from step 2.
5. In the app, an exec opens the right member and marks them paid, or taps **Link to imported member**, the right way
   (or not at all). Someone whose own verified email is on the entry is activated by closing and reopening the app.

## 11. At the door

- **If the Wi-Fi fails at the door**, check the card by eye instead of scanning: the photo matches the face, it
  says **ACTIVE** with the 2026–27 year, the frame shimmers and the clock is ticking (a screenshot is frozen).
  People let in this way won't be on the event's attendance list.
- Tell members to **Add to Home Screen** (the hint under their card). On iPhones, Safari may clear a website's
  saved data after about 7 days without a visit; then the card can't open offline until they reconnect. Opening
  it from the home-screen icon avoids that.

## 12. Before next season (by Sept 2027)

- Import the 2027–28 list **on or after September 1, 2027**. The app always imports for the current membership year,
  and that changes on September 1 (Toronto time); the Import list screen shows it. Before then, returning members
  would be skipped as already imported and new people would be put on the 2026–27 list. If that happens, import the
  same list again after September 1.
- Returning members are **renewed**: their entry moves to the new year and can be claimed again. The result shows
  Added, Renewed and Skipped separately. They become ACTIVE the next time they open the app with that email.
- Anyone who was linked by hand because they signed up with a different email needs **Link to imported member**
  again. The entry's `previousYears` shows which account (`claimedBy`) used it before.
- Nothing is lost: each renewed entry keeps the old name and `claimedBy` under `previousYears`, and past payments in
  `memberships` are not touched.

## 13. Removing a member's data

What is stored, what the delete script removes and keeps, and the open questions to settle before launch are in
[`DATA.md`](DATA.md). Read its "To decide before launch" list before the booth day. Run
`scripts/delete-member.mjs` and `scripts/orphan-photos.mjs` only as the project Owner, and try the dry run first.

## 14. Before Jesthan leaves the club

- Firebase console > Project settings > Users and permissions: add the next owner (a club account) as **Owner**,
  then remove Jesthan only after they have accepted.
- Make sure the Blaze billing account and the $5 alert belong to the club (Google Cloud Billing > Account management).
- Give the new owner this repo, the `.env` values, and this file.
- Make at least two execs (step 6), so one lost login is not a lockout.
