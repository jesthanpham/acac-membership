# ACAC Membership App: Launch Checklist

For club execs. Nothing here has been done yet. Do the steps in order.
**Do not run any deploy command until Jesthan says so.**

## 1. Create the real Firebase project (Jesthan's account)

1. Go to the Firebase console and create a project (for example `acac-membership`).
2. Upgrade it to the **Blaze (pay-as-you-go)** plan. Cloud Functions need it.
3. In Google Cloud Billing, add a **$5 budget alert** so nobody gets a surprise bill.
4. Turn on: Authentication (Email/Password), Firestore (region `northamerica-northeast2`, Toronto, production mode),
   Storage, Hosting.
5. Add a **Web app** (Project settings > Your apps) and copy its config values.

## 2. Point the code at it

- `.firebaserc`: change `"default": "demo-acac"` to the real project id.
- Copy `.env.example` to `.env` and fill in the six `EXPO_PUBLIC_FIREBASE_*` values from the web app.
  Leave `EXPO_PUBLIC_USE_EMULATORS=0`. Never commit `.env`.
- Functions run in `northamerica-northeast2`. The app already expects that.

## 3. Photo CORS (so the card can work offline)

The card downloads the photo once and keeps a copy for offline use. Storage must allow that from the website.

1. Edit `cors.json` and replace `YOUR-PROJECT-ID` with the real project id (add your custom domain too, if any).
2. Run (needs the Google Cloud SDK, `gsutil`):

```
gsutil cors set cors.json gs://YOUR-STORAGE-BUCKET
```

The bucket name is `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` in `.env`. Without this the photo still shows online,
but will not appear when the phone is offline.

## 4. Firestore indexes

None to create. Every query in the app uses a single field (event date, check-in time, name or email prefix,
`uid`, `hidden`, `pendingPhotoPath`), and Firestore builds those automatically. If a screen ever shows an error
containing a "create index" link, open the link and click Create.

## 5. Deploy (run only when Jesthan says so)

```
npm run build:web
firebase deploy --only firestore:rules,storage,functions,hosting
```

`build:web` also builds the offline service worker (`dist/sw.js`). Do not skip it.

## 6. Make the first exec by hand

Nobody can make themselves an exec, so the first one is set in the console:

1. Have that person sign up in the app first (so their user record exists).
2. Firebase console > Firestore > `users` > open their document.
3. Add a field `role` (string) with the value `exec`. Save.
4. They sign out and back in. They now see the Members tab and can promote other execs in the app.

## 7. Import the 2026–27 list

1. Make a CSV with headers `name,email` (one person per row), for example:
   ```
   name,email
   Jesthan Pham,jesthan@example.com
   ```
2. As an exec, open Members > Import list, choose the file, check the preview and any skipped lines, then Import.
3. People on the list become ACTIVE when they sign up (or sign in) with that same email.

## 8. Booth rehearsal (campus Wi-Fi)

Do this once, with at least two execs, before the real booth day. Test on the campus Wi-Fi, because that is where the
booth will be.

## 9. Real-phone test checklist

Run these on real phones, on the live site or on a Firebase Hosting **preview channel**. Phones only allow the camera,
the offline service worker and Add to Home Screen over **HTTPS**, so a laptop on the same Wi-Fi (`http://192.168...`)
will not work for these checks.

To make a preview channel (**run only when Jesthan says so**):

```
npm run build:web
firebase hosting:channel:deploy rehearsal
```

It prints an HTTPS link to open on the phones. (A preview channel uses the real project's data, so the test people
it creates are real; delete them afterwards.) `npm run emulators` on a laptop is for desktop-browser checks only.

- [ ] Sign up at the booth with a selfie. The card shows **Pending payment** and **Photo pending**.
- [ ] An exec scans the member's pending QR and marks **Paid · cash**.
- [ ] The member's card turns **ACTIVE** without reloading.
- [ ] An exec approves the photo; it appears on the card.
- [ ] Door scan: a member shows **Member price**. A second scan of the same card shows the duplicate warning.
- [ ] Door scan: adding a **+1 non-member** shows **Not a member: regular price** and counts correctly.
- [ ] Airplane mode: close the app, switch on airplane mode, open it again. The card, photo and QR still show.
- [ ] Leave the scanner screen. The phone's camera light turns **off**.
- [ ] iPhone (Safari): Share > Add to Home Screen. Open from the icon; it opens full screen and the hint is gone.
- [ ] Android (Chrome): tap **Install** under the card (or the browser menu > Install app). Open from the icon.

## 10. Before Jesthan leaves the club

- Firebase console > Project settings > Users and permissions: add the next owner (a club account) as **Owner**,
  then remove Jesthan only after they have accepted.
- Make sure the Blaze billing account and the $5 alert belong to the club (Google Cloud Billing > Account management).
- Give the new owner this repo, the `.env` values, and this file.
- Make at least two execs (step 6), so one lost login is not a lockout.
