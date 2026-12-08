# YourKhata — the phone app (`mobile/`)

About four in five people use YourKhata on a phone, through a mobile browser.
This is the native app they move to. The owner's words: someone who used the
web app on their phone should switch to the app "without facing any
problems", and it should be a **proper mobile app**, not the web copied into a
frame (owner, 24 Nov 2026).

So the rule is: **the same data and business rules as the web; the look of
the mobile design canvas; the behaviour of a phone.** Every screen copies its
artboard on the canvas (https://claude.ai/artifact/Khtpk596GNUJPDsdakvEYx —
owner, 3 Dec 2026: "all the design and styling should be same as that
artifact"): bottom tabs per app, filter chips, sheets, the big You gave / You
got buttons on the thumb line, Android's Back, the code autofilled, the
session in the Keychain.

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
| `react-native-svg` | **New.** The canvas draws every icon as a stroke path; React Native cannot draw a path without it. One icon component, `UbIcon`, holds the canvas's paths. |
| `@formatjs/intl-locale`, `@formatjs/intl-pluralrules` | **New.** Hermes on Android ships `Intl` without `Locale` or `PluralRules`, so every plural message printed its raw id. Loaded first, for en and hi only. |

Dev only: the template's Jest/ESLint/Babel, `@testing-library/react-native`,
`@types/node`, TypeScript 5.9 (the web's major).

**Not added, on purpose:** a navigation library (Money Book is five tabs and
a small stack of pushed screens, `src/features/moneybook/navigation.tsx`,
with Android's Back popping it — three packages for that is not worth it
yet), an icon set, an animation library, Detox/Appium (the device harness is
`adb` + Node).

## How it stays the same as the web

- **Where the web comes from.** The app lives on `main` and touches nothing
  outside `mobile/` (owner, 24 Nov 2026); the live web is `dev`. So the files
  the app needs — the locale JSON and the token CSS — are taken byte for byte
  from `origin/dev` into `vendor/web/` by `npm run sync:web`, with the commit
  in `vendor/web/SOURCE.json`. Never edit them; `npm run sync:check` says when
  dev has moved on.
- **Colours, type, spacing, radii** are the canvas's: `src/theme/index.ts`
  holds its LIGHT and DARK palettes key for key, its type scale and corner
  sizes. (`npm run tokens` still generates the web's tokens from the CSS, to
  notice when the web's palette moves.)
- **Words** are the web's own locale JSON where the canvas uses the web's
  words, and `src/i18n/app/*.json` (English and Hindi) where the canvas says
  it differently. A test checks every id the source uses
  exists in English and Hindi. *YourKhata* is always Latin script.
- **Fonts:** Plus Jakarta Sans, and **Mukta for Hindi**, as the canvas sets
  them (both OFL, in `assets/fonts`, linked with `npx react-native-asset`).
  `useFont()` picks the family by language and gives Hindi a 15% taller line.
  Three Android traps found on the emulator, all handled: a fallback font
  cut Hindi short, the default line breaker wrapped Devanagari early
  (`textBreakStrategy="simple"` in `UbText`), and text kept its English width
  after a language switch (Money Book remounts on `locale`).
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
MOBILE_API_LOG=/path/to/api.log node e2e/hub.mjs            # the Apps hub, both sizes, en + hi
MOBILE_API_LOG=/path/to/api.log node e2e/home.mjs           # Business Home, both sizes, en + hi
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
src/design-system/           Ub* components, each the canvas's component
src/theme/                   the canvas's palettes, type scale, radii; useColours
src/i18n/                    the web's catalogues + app-only words, useTranslation
src/store/                   makeStore, typed hooks, app + snackbar slices
src/navigation/              RootNavigator — which screen, from the session
src/features/<x>/            api/ redux/ screens/ components/ view-model/ validation/
e2e/                         journey, edges, monkey — adb + Node
```

Feature code may not import `Text`, `TextInput`, `Button` or
`TouchableOpacity` from `react-native` (ESLint): it builds from the design
system.

## What is built, and what is next

Built: sign-in (number → six-digit code, the landing rule) and the whole
**Money Book**: People, a person's page, You gave / You got with the
canvas's number pad, Add person, Reminders (opens WhatsApp with the server's
text; nothing is sent by the app), Report, Old dues, More (language, sign
out). Light and dark, English and Hindi. **Your businesses** (the hub) and
**setting up a business** in four steps — what you sell, your shop, GST,
ready — with the web's calls (`POST /tenants`, then `PATCH /tenants/current`
to step 4), an unfinished business continued rather than made twice
(`e2e/setup.mjs`).

Built on the phone against `origin/dev` (8 Dec 2026): Home, Sales, bills with
returns and exchange, estimates, sales orders and challans (new, edit draft, send,
convert), purchases and purchase orders (new, record, pay, return), items and
stock, contacts and khata, payments, cashbook, expenses, reports including the
Schedule H register, settings, team, notifications, Money Book, Library and
Lending. `e2e/documents.mjs` drives the writing screens end to end.

Still on the website only, each for a reason:

1. **Print labels** and a printed bill: Android printing needs a native print
   bridge, which needs its own ADR (ADR-021).
2. **Imports**: a file wizard; picking a CSV on the phone needs a document
   picker beyond ADR-065's photo picker.
3. **Contact tags**, **Item masters** (categories, units) and **Business days**:
   not built yet, next in line.
4. **Store builds:** app icon, splash, signing, Play internal track; iOS is
   left out for now (owner, 8 Dec).

## Open

- iOS: the project builds on any Mac with Xcode; this Mac's `xcode-select`
  points at the Command Line Tools, so the iOS simulator run is pending Xcode.
- Not yet built from the canvas, deliberately (a button that does nothing
  teaches a merchant the app is broken): "Pick from phone contacts" (needs
  the contacts permission and a native module), an opening balance on Add
  person (no field on the server's people endpoint), and the person page's ⋮
  menu (edit, archive).
- Setup differs from the canvas in two places, both for the server's sake:
  step 2 asks for the **state** (the server needs it to make the business,
  and a shop without GST has no GSTIN to read it from), and step 3 has no
  **usual GST rate** (the server has no such setting; every bill picks its
  own rate, 0% too).
- No country picker yet: India's +91 only. The web takes any country.
