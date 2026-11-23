# YourKhata — the phone app (`mobile/`)

About four in five people use YourKhata on a phone, through a mobile browser.
This is the native app they move to. The owner's words: someone who used the
web app on their phone should switch to the app "without facing any
problems", and it should be a **proper mobile app**, not the web copied into a
frame (owner, 24 Nov 2026).

So the rule is: **the same words, colours, data and business rules as the web;
the behaviour of a phone.** Pull to refresh, the next page as you scroll,
filters in a bottom sheet, Android's Back button, the code autofilled from
the message, the session kept in the Keychain.

## Stack

React Native **0.88.1, bare CLI** (`ios/` and `android/` checked in — the
owner asked for the CLI, not Expo), TypeScript strict, Hermes.

| Package | Why |
|---|---|
| `@reduxjs/toolkit`, `react-redux` | The web's state pattern: slices + `createAsyncThunk`. |
| `axios` | The web's transport; its adapter is also the test seam (no mock library). |
| `react-intl` **7** | The web's i18n, same major, so an ICU plural reads the same. |
| `react-hook-form`, `yup`, `@hookform/resolvers` **3** | The web's forms and schemas. |
| `react-native-keychain` | **New.** A session token belongs in the Keychain / Keystore, never AsyncStorage. |
| `react-native-safe-area-context` | Ships with the template; notches and the home indicator. |

Dev only: the template's Jest/ESLint/Babel, `@testing-library/react-native`,
`@types/node`, TypeScript 5.9 (the web's major).

**Not added, on purpose:** a navigation library (two screens are a switch on
the session — React Navigation's three packages come with the first screen
pushed on top of another, the person page), an icon set, an animation
library, Detox/Appium (the device harness is `adb` + Node).

## How it stays the same as the web

- **Where the web comes from.** The app lives on `main` and touches nothing
  outside `mobile/` (owner, 24 Nov 2026); the live web is `dev`. So the files
  the app needs — the locale JSON and the token CSS — are taken byte for byte
  from `origin/dev` into `vendor/web/` by `npm run sync:web`, with the commit
  in `vendor/web/SOURCE.json`. Never edit them; `npm run sync:check` says when
  dev has moved on.
- **Colours, spacing, radii** are generated from that CSS: `npm run tokens`
  writes `src/theme/tokens.generated.ts`, and a test fails when it is stale.
- **Words** are the web's own locale JSON. `src/i18n/app/*.json` holds the
  handful of words only the app says. A test checks every id the source uses
  exists in English and Hindi. *YourKhata* is always Latin script.
- **Font:** Plus Jakarta Sans (the web's `--font-sans`, OFL), bundled in
  `assets/fonts` and linked with `npx react-native-asset`. Devanagari falls
  back to the system font (the web uses Mukta — see "Open" below).
- **Money** is grouped from the decimal string (`src/utils/money.ts`), not via
  the phone's ICU data, so an Android build without `en-IN` cannot print
  `₹123,456.50`.
- **Rules ported with their tests:** `entryRoute` (where a sign-in lands),
  `moneybookDisplay` (rows, days, sides), the OTP flow's error wording.

## Sign-in and the session (no backend change)

The server already supports a native client. The app sends `X-Client: api`,
so `/auth/otp/verify` and `/auth/refresh` return `access_token` and
`refresh_token` in the body (PLT-01 FR-4), and every request carries
`Authorization: Bearer …`, which `CookieOrBearerJWTAuthentication` accepts and
exempts from CSRF. Tokens live in the Keychain (`src/api/tokenStore.ts`).

The transport (`src/api/client.ts`) refreshes **once** for every request that
saw a 401 together, never on the sign-in doors, and signs the phone out only
when the server refuses the refresh — no signal keeps the session. A session
signed out from Settings → Devices on the web ends on the app's next request.
The app appears on Devices as "Android app" / "iPhone app".

## Run it

```bash
cd mobile && npm ci
npm start                      # Metro on :8081
npm run android                # emulator or device
cd ios && bundle install && bundle exec pod install && cd .. && npm run ios   # needs Xcode
```

A debug build talks to `http://10.0.2.2:8000` (Android emulator) or
`http://localhost:8000` (iOS simulator). Serve the API from a checkout of
**`dev`** (the live backend: OTP sign-in, Money Book), never this branch's
`backend/`, with `UB_OTP_PROVIDER=console` so the code is printed in its log:

```bash
git worktree add ../yk-dev-api origin/dev --detach
cd ../yk-dev-api/backend
UB_OTP_PROVIDER=console POSTGRES_DB=yourkhata_mobile_e2e python manage.py migrate
UB_OTP_PROVIDER=console POSTGRES_DB=yourkhata_mobile_e2e \
  python manage.py runserver 0.0.0.0:8000 --noreload > /tmp/yk-api.log 2>&1 &
```

A database of its own keeps the harness's made-up numbers out of anybody's
book. (`e2e/serve-api.sh` on dev also works, but its `pkill` stops every API
on the machine.)

**An installable APK** (debug-signed, the JS bundle inside, pointed at the
release API host):

```bash
cd android && ./gradlew assembleRelease   # → app/build/outputs/apk/release/app-release.apk
```

It is signed with the template's debug key until a real upload key exists —
fine to side-load for testing, not for the Play Store.

## Gates

```bash
cd mobile
npm run type-check && npm run lint && npm test      # CI runs these
npm run sync:check                                     # vendor/web still matches origin/dev

# On a running emulator, with the API (console OTP) and Metro up:
MOBILE_API_LOG=/path/to/api.log node e2e/journey.mjs --shots
MOBILE_API_LOG=/path/to/api.log node e2e/journey.mjs --shots --size=720x1280
MOBILE_API_LOG=/path/to/api.log node e2e/edges.mjs
MOBILE_API_LOG=/path/to/api.log node e2e/monkey.mjs          # 3 seeds × 2 sizes × 300 steps
```

Screenshots land in `/tmp/e2e-shots/mobile`. The harnesses find controls by
`testID` (a node's `resource-id` on Android), assert requests in the API log
and read figures back from the API, and **measure** that nothing runs past
the screen's edge.

## Layout

```
App.tsx                      providers: store, words, safe areas, the one snackbar
src/api/                     client.ts (transport), tokenStore.ts (Keychain)
src/design-system/           Ub* components rebuilt on RN primitives
src/theme/                   tokens.generated.ts + type scale + useColours
src/i18n/                    the web's catalogues + app-only words, useTranslation
src/store/                   makeStore, typed hooks, app + snackbar slices
src/navigation/              RootNavigator — which screen, from the session
src/features/<x>/            api/ redux/ screens/ components/ view-model/ validation/
e2e/                         journey, edges, monkey — adb + Node
```

Feature code may not import `Text`, `TextInput`, `Button` or
`TouchableOpacity` from `react-native` (ESLint): it builds from the design
system.

## What is in this first step, and what is next

In: sign-in (number → six-digit code), the landing rule, the Money Book
People list (figures, search, filters, paging, pull to refresh, every empty
and error state), light and dark from the web's tokens, English and Hindi.

Next, in order — each a piece of its own, tested to the same bar:

1. **Money Book person page** (I2) + React Navigation stack; rows open it.
2. **Add person and Add entry** (You gave / You got) — the first writes, with
   idempotency keys and the lost-reply case.
3. **Report, Reminders (WhatsApp share), Old dues, Money Book settings.**
4. **More tab:** profile, language, Devices, Sign out; the bottom tab bar.
5. **Apps hub and business switching**, then the Business app's phone screens
   (Customers, Items, Bills) one at a time, then Library and Ledger.
6. **Store builds:** app icon, splash, signing, release API host, Play
   internal track and TestFlight.

## Open

- iOS: the project builds on any Mac with Xcode; this Mac's `xcode-select`
  points at the Command Line Tools, so the iOS simulator run is pending Xcode.
- Devanagari uses the system font, not Mukta: React Native cannot fall back
  per glyph inside one family. Bundling Mukta means choosing the family by
  language — a decision for the Hindi pass.
- No country picker yet: India's +91 only. The web takes any country.
