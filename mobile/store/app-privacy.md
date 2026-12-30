# Privacy answers for the stores

From what the code does (relay/src/api.js, relay/migrations/, js/cloud.js). Must match privacy.html and
ios/App/App/PrivacyInfo.xcprivacy. Re-check if the app starts collecting anything new.

## Apple: App Privacy (App Store Connect > App Privacy)

"Do you or your third-party partners collect data from this app?" **Yes.**

| Data type | Collected | Linked to the user | Used for tracking | Purpose |
| --- | --- | --- | --- | --- |
| Contact info > Name | Yes | Yes | No | App functionality |
| Contact info > Email address (therapists) | Yes | Yes | No | App functionality |
| Health & fitness > Health (plan, session results, how it felt) | Yes | Yes | No | App functionality |
| Health & fitness > Fitness (exercise reps and ranges) | Yes | Yes | No | App functionality |
| Identifiers > User ID (username, account id) | Yes | Yes | No | App functionality |

Not collected: location, contacts, photos or videos (the camera picture is processed on the device and never
leaves it, which Apple does not count as collection), audio, browsing or search history, purchases, financial
info, diagnostics, usage data, advertising data. No tracking, no third-party SDKs that collect data.

IP addresses in the server's sign-in records are used only for account security; Apple's form has no
separate line for that when the address isn't used to find location. If you'd rather be cautious, add
"Diagnostics > Other diagnostic data" or ask in App Store Connect help.

## Google Play: Data safety (Play Console > App content > Data safety)

- Does your app collect or share any of the required user data types? **Yes, collects.** Shares: **No.**
- Is all data encrypted in transit? **Yes** (HTTPS only; cleartext is blocked).
- Do you provide a way for users to request that their data is deleted? **Yes**, by email (see the open decision on account deletion in checklist.md; Play also needs a deletion web link).

| Data type | Collected | Shared | Optional? | Purpose |
| --- | --- | --- | --- | --- |
| Personal info > Name | Yes | No | Required | App functionality, Account management |
| Personal info > Email address (therapists) | Yes | No | Required for therapists | Account management |
| Personal info > User IDs | Yes | No | Required | Account management |
| Health and fitness > Health info | Yes | No | Required | App functionality |
| Health and fitness > Fitness info | Yes | No | Required | App functionality |

Processed ephemerally / not collected: camera video (on-device only). Data is not processed by third
parties for their own use; Cloudflare hosts the server as a service provider.

## Google Play: other App content forms

- **Health apps declaration:** pick the health features that apply (for example "Physical therapy /
  rehabilitation", "Medical: not a medical device"). Say it is not regulated as a medical device and give the
  disclaimer text from the listing.
- **Camera permission:** no special declaration is needed (it isn't a restricted permission), but the app's
  first camera screen explains why it's used.
- **Ads:** No ads.
- **Target audience:** 18+ only, unless you want children (pediatric rehab) to use it; choosing under-13
  brings Google's Families policy and is a separate decision.
- **Government app:** No. **Financial features:** None. **News app:** No.
