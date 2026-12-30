# Store submission checklist

Everything the code can do is in PR 34. These steps are Bhuvan's: they need his accounts, money,
signature or decisions. In order.

## 1. Decisions before anything is submitted

- [ ] **Account deletion.** Apple (guideline 5.1.1(v)): an app that lets people create an account must let
      them start deleting it inside the app. Google Play also asks for a web link where people can request
      deletion. ReConnect lets patients and therapists create accounts with a facility code, and you decided on
      Dec 24 that patients can't delete their session history. Options: (a) a "Delete my account" button that
      sends a deletion request you (or the clinic) carry out, keeping the records the clinic must keep;
      (b) full deletion by the server; (c) take sign-up out of the apps so accounts are only made by therapists
      on the website (Apple then doesn't require in-app deletion, though people expect it). Nothing is built yet.
- [ ] **Who publishes.** Apple guideline 5.1.1(ix): apps in healthcare "should be submitted by a legal entity
      that provides the services, and not by an individual developer." An individual account may be rejected.
      An organization account needs a legal entity with a D-U-N-S number (a company, or your university lab or
      UT's own account). Google lets individuals publish but shows the developer's name and, for organizations,
      verified details.
- [ ] **Privacy page.** Read `privacy.html` (in this PR) and correct anything; it goes live at
      https://reconnectrehab.app/privacy.html when the PR is merged. Both stores require it.
- [ ] **Children.** Decide whether the apps are for adults only (simplest) or also for children (pediatric
      rehab): Google's Families policy and Apple's Kids rules then apply.
- [ ] **Medical category and wording.** The listing (listing.md) avoids claims of measuring, diagnosing or
      treating. Keep it that way in screenshots too, so the app stays exercise practice and tracking for the
      therapist.

## 2. Accounts and fees

- [ ] **Apple Developer Program:** $99 a year, at developer.apple.com/programs (individual or organization, see
      above). Needs an Apple Account with two-factor sign-in.
- [ ] **Google Play Console:** $25 once, at play.google.com/console. Identity verification takes a few days.
      New personal accounts (made after Nov 13 2023) must run a **closed test with at least 12 testers opted in
      for 14 days in a row** before they can publish to everyone. Organization accounts skip this.

## 3. Turn on sign-in from the apps (accounts server)

- [x] Done Dec 29 2026 on Bhuvan's yes: the live relay's `ALLOWED_ORIGINS` setting now also lists
      `capacitor://localhost` (iPhone) and `https://localhost` (Android), as in `relay/wrangler.jsonc`. Only that
      setting changed (Worker version e5ab14b6; the code is the same). To check it again: Actions > Phone apps >
      Run workflow > "check_server".

## 4. Signing keys (never put these in the repo or send them to anyone)

Android upload key, on your computer (PowerShell; keytool comes with Android Studio's JDK, at
`C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe`):

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore reconnect-upload.jks -alias reconnect -keyalg RSA -keysize 4096 -validity 10000
```

Keep `reconnect-upload.jks` and its passwords in a password manager and a backup. Then either:
- build on your computer: create `mobile/android/keystore.properties` (git-ignored) with
  `storeFile=C:/path/to/reconnect-upload.jks`, `storePassword=...`, `keyAlias=reconnect`, `keyPassword=...`; or
- build on GitHub: add the secrets `RECONNECT_UPLOAD_KEYSTORE_BASE64` (from
  `[Convert]::ToBase64String([IO.File]::ReadAllBytes("reconnect-upload.jks"))`), `RECONNECT_UPLOAD_STORE_PASSWORD`,
  `RECONNECT_UPLOAD_KEY_ALIAS`, `RECONNECT_UPLOAD_KEY_PASSWORD` (repo Settings > Secrets and variables > Actions).

In Play Console, keep **Play App Signing** on (the default): Google holds the app signing key and your file is
only the upload key, so a lost upload key can be reset.

iPhone signing, without a Mac (GitHub Actions does the Xcode work):
- [ ] In App Store Connect > Users and Access > Integrations > App Store Connect API, create a key with the
      **Admin** role (needed for automatic signing). Download the `.p8` once.
- [ ] Add repo secrets `APPLE_TEAM_ID` (Membership details), `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`
      (the whole text of the .p8 file).
- [ ] In App Store Connect > Apps, create the app: name "ReConnect: Home Rehab", bundle ID
      `app.reconnectrehab.reconnect` (register it under Certificates, Identifiers & Profiles first), SKU anything.
- [ ] Actions > Phone apps > Run workflow, tick "ios_testflight". The build appears in TestFlight in about
      30 minutes; install TestFlight on an iPhone to try it.

## 5. Try it on real phones (not done yet)

- [ ] Android: download the `.apk` from the latest "Phone apps" run (Actions > run > Artifacts), install it
      (allow installs from your browser), and check: sign in as the Spero test patient, a camera exercise
      (Grip & Release, Lantern Lift), Read it to me, the screen staying on during an exercise, a provider
      sign-in, saying no to the camera and turning it back on in Settings.
- [ ] iPhone: the same through TestFlight.
- [ ] Send Claude anything that looks wrong.

## 6. Store listings

- [ ] Text from `listing.md`; privacy answers from `app-privacy.md`.
- [ ] Screenshots: take them on the phones (sign-in screen, today's plan, an exercise demo, an exercise with the
      camera window, a provider's patient page), with test data only, no real patient names.
      Apple needs a 6.9-inch iPhone set (1320 x 2868) and, since the app runs on iPad, a 13-inch iPad set
      (2064 x 2752). Google needs at least 2 phone screenshots, a 512 x 512 icon (`mobile/assets/icon-only.png`
      scaled) and a 1024 x 500 feature graphic.
- [ ] **Reviewer test accounts:** make a separate test facility, patient and therapist for reviewers (Claude
      can make them on your word), with a plan that has exercises today, and put the logins in
      `review-notes.md` only when pasting into the stores.
- [ ] Content rating questionnaire (Google, IARC) and age rating (Apple).
- [ ] Google: Data safety, Health apps declaration, App access (paste review-notes.md), Ads: none, Target audience.
- [ ] Apple: App Privacy, export compliance is already answered in the app (no non-exempt encryption).

## 7. Submit (yours)

- [ ] Google: upload the signed `.aab` to the closed test track, add 12+ testers, wait 14 days, then apply for
      production access and roll out.
- [ ] Apple: choose the TestFlight build on the version page and Submit for Review.

## Why these choices

- **Capacitor, with the files inside the app:** the exercises are 137 web pages' worth of camera tracking,
  3D scenes and games. Rewriting them natively would take months and split the code. Packaging the same files
  keeps one code base, keeps working when the connection drops, and Apple can review exactly what runs (the app never
  downloads new code). Apple's guideline 4.2 rejects "repackaged websites"; the camera tracking, offline
  exercises and native keychain sign-in make this more than a website, but it is still a review risk.
- **Left out of the apps:** the heaviest pose model, RTMPose and ONNX Runtime (computer only), so the apps are
  about 47 MB instead of 130 MB.
