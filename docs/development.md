# Development

The quickest way to run Pudding is described in the [readme](../README.md#development). This page has the details.
How it is meant to work is in the [specification](specification.md), how it looks and speaks in the
[brand kit](../brand/README.md).

Pudding was called Fling up to version 1.5.0. The old name stays in everything that installed apps, links and servers
depend on: the package `de.garritfra.fling`, the scheme `fling://`, the storage keys `fling:*`, the Firebase projects and
the web address.

## Setup

Requirements: Node 22, Java 25 (Firestore emulator), Android SDK for local builds
or an EAS account for cloud builds.

```bash
npm install
npm run typecheck && npm run lint
npm test                # Parser, units, lists, catalog matching, recipes
npm run test:rules      # Security rules in the emulator
npm run test:functions  # Cloud Functions in the emulator, needs `npm --prefix functions ci`
```

## Structure

```
index.ts                 Entry point: router, assistant functions and widget
schema/                  Zod data model (single source of truth)
firestore.rules          Security rules
src/app/                 Routes (Expo Router), only thin re-exports
src/core/                Core: Firebase, sign-in, session, household, people, invitation
src/catalog/             Catalog (shared by all modules): items, labels, shops (`List`), item sheet
src/i18n/                UI texts in English and German
src/lib/                 Pure logic: parser, units, catalog matching, lists, starter content
src/modules/shopping/    Shopping list module (api.ts = public interface for other modules)
src/modules/checklists/  Lists that are not for shopping, sharing them by link, and the tab they share with the shopping list
src/modules/recipes/     Recipes module: import and export, form, scaling, cooking mode, adding to the shopping list
functions/src/pages/     Public pages of shared recipes, invitations and lists, served by a Cloud Function
src/assistant/           What assistants such as Gemini can do in the app (runs without the UI)
src/widget/              What the widget on the home screen shows and does (runs with and without the UI)
src/legacy/              Welcome and import of lists and templates from the Flutter app
src/modules/index.ts     Module registry (one tab per module, controlled by household.activeModules)
modules/fling-assistant/ Native Android module: offers src/assistant/ to the system as AppFunctions
modules/fling-widget/    Native Android module: draws the widget and collects what is done in it
test/unit/               Unit tests (vitest)
test/rules/              Security rules tests against the Firestore emulator
```

Imports only go one way, and `npm run lint` checks it: `src/ui`, `src/lib` and `src/i18n` do not know the
features. `src/core` only uses those, except for its screens. The same goes for `src/catalog`, which also uses the core:
only its screens, which include the item sheet, know the modules. Recipes use the shopping list, not the other way around.

Modules are turned on and off per household in the “Household” tab (`household.activeModules`).
Existing households have to activate “Recipes” there once; new ones have it from the start.

## Translations

The app is available in English and German. To add a text, add its key to both `src/i18n/en.ts` and
`src/i18n/de.ts`; the types enforce that both languages have every key. Code, comments and docs are
in English.

## Privacy policy

The app shows [`PRIVACY.md`](../PRIVACY.md) itself: `metro.markdown.js` lets it import the file as text, and
`src/lib/markdown.ts` reads the small part of Markdown the file uses. Update it, in both languages and with a new date,
whenever Pudding stores something new, sends data somewhere else or keeps it longer. `npm test` checks that both
languages have the same structure.

## Firebase projects

| Variant | `APP_VARIANT` | Firebase project | Android package | Configuration |
|---|---|---|---|---|
| development (default) | `development` | new `dev` project | `de.garritfra.fling.dev` | `firebase/dev/google-services.json` |
| production | `production` | `fling-list` | `de.garritfra.fling` | `firebase/prod/google-services.json` |

One-time setup for the **dev project**:

1. Create a Firebase project, create Firestore in **`europe-west3`** (cannot be changed later).
2. Authentication → enable Google, Email/Password and Anonymous as providers. Anonymous is for guests of a shared list.
3. Register the Android app `de.garritfra.fling.dev`, enter the SHA-1 of the debug/EAS keystore
   (`npx eas-cli credentials` shows the EAS fingerprint).
4. Put `google-services.json` at `firebase/dev/google-services.json`.
5. Add `"dev": "<project-id>"` to `.firebaserc`. CI deploys the rules, indexes and functions to it on
   every push to `main`, see [`deployment.md`](deployment.md).

The web client ID for Google Sign-In is read automatically from the respective
`google-services.json` at build time (see `app.config.ts`).

## Running the app

The app needs a development build (native modules); Expo Go is not enough.

```bash
npx expo run:android          # build and install locally
npm start                     # Metro for the development build
```

## In the browser

```bash
npm run web                   # with the dev Firebase project, no device or build needed
```

The web app consists of the same screens. `metro.config.js` replaces `react-native-firebase` with the Firebase JS SDK;
the few other differences are in `.web.ts(x)` files next to the native ones, and `src/ui/layout.ts` decides how large
windows are used. Not available in the browser: push notifications, assistant functions and importing recipes from a
link (browsers do not let a website read the pages of another one). The page itself needs a connection to load; once it
is open, it also works offline.

CI deploys every push to `main` to [fling-list.web.app](https://fling-list.web.app).

## Links and public pages

Links to shared recipes (`/r/{id}`), invitations (`/join/{code}`) and lists (`/l/{token}`) lead to small pages of their own, not to the web app.
The Cloud Function `pages` creates them (`functions/src/pages/`), and the rewrites in `firebase.json` pass their
addresses on. They use the parser, the scaling and the texts of the app: esbuild bundles what they import from `src/`
into the function. Everything a user wrote goes through the `html` template, which escapes it. Colors are copied from
`src/ui/theme.ts`.

- `src/lib/links.ts` knows all addresses. The domains per Firebase project are in `firebase/webHosts.json`. To move to
  another domain, put it first and keep the old one, because links to it stay in use. `pudding.slashdev.space` is
  temporary, so it comes second: its links work, but new ones do not use it.
- Before a domain goes into that file, connect it to the Hosting site in the Firebase console and add it to the
  authorized domains of Firebase Authentication (for signing in with Google). Only release the Android app once
  `assetlinks.json` loads there: on Android 11 and older, one domain that fails the check affects the others too.
- Do not redirect the old domain. Browsers keep sign-ins, guests of shared lists and offline data per domain.
- The page of a list is only there for the preview in a chat. It leads on to the web app right away (`/shared-list/{token}`).
- The Android app opens these links itself (`intentFilters` in `app.config.ts`). Android checks this against
  `https://<domain>/.well-known/assetlinks.json`, which Firebase Hosting creates from the SHA-256 fingerprints registered
  for the Android app in the Firebase console. For Google Play, that is the app signing key.
  To see the result: `adb shell pm get-app-links de.garritfra.fling`.
- To open a link without that: `adb shell am start -a android.intent.action.VIEW -d fling://r/<id>`.
- With the emulators, links lead to the Hosting emulator on port 5050. For what comes after the page, it needs the web app:
  `EXPO_PUBLIC_USE_EMULATOR=true npm run build:web`.

## With the emulator

```bash
npm --prefix functions ci     # once
npm run emulators             # Auth, Firestore, Functions, Cloud Tasks and Hosting, keeps its data in .emulator-data/
npm run start:emulator        # Metro; the app shows an "Emulator" badge
# In the browser instead of the development build: EXPO_PUBLIC_USE_EMULATOR=true npm run web
# Physical device instead of the Android emulator: EXPO_PUBLIC_EMULATOR_HOST=<IP of your computer>
```

Production builds ignore the switch. More in [`deployment.md`](deployment.md).

## Assistant functions

Assistants reach the app through [AppFunctions](https://developer.android.com/ai/appfunctions) (Android 16+).
A function consists of its declaration in `BaseAssistantService.kt`, whose comments the assistant reads, and
the action of the same name in `src/assistant/actions.ts`. Changes to the Kotlin part need a new build.

Without an assistant, call them on a device or emulator with Android 17:

```bash
adb shell cmd app_function list-app-functions --package de.garritfra.fling.dev
adb shell "cmd app_function execute-app-function --package de.garritfra.fling.dev \
  --function 'de.garritfra.fling.assistant.BaseAssistantService#addShoppingItems' \
  --parameters '{\"items\":[\"2 l milk\"]}'"
```

## Widget

The widget is drawn natively from a copy of the lists, so it is there without starting JavaScript. What it shows and what
a tap does is decided in `src/widget/`:

- `data.ts` creates the copy, with all texts in the language of the app. While the app runs, `WidgetSync.tsx` passes it on
  with every change.
- What is done in the widget is stored on the device first. `SyncWorker.kt` then hands it over to `actions.ts` as a headless
  JS task, the same way as the assistant functions, and gets a new copy back. It also does so every 30 minutes without
  changes. To keep the number of reads in Firestore low, `actions.ts` only asks the server for open entries.

Changes to the Kotlin part and the layouts need a new build. The development build only syncs the widget while Metro is
running. To try it out without Metro, use `npx expo run:android --variant release`. Logs: `adb logcat -s FlingWidget`.

## Pull request previews

`.github/workflows/preview.yml` publishes the JavaScript of each pull request with EAS Update and comments
a QR code that opens it in the installed development build ("Pudding (dev)", dev Firebase project). Changes
to native dependencies, the app config or the app version need a new development build, and changed
Firestore rules are not deployed. Pull requests from forks and Dependabot get no preview.

The workflow is skipped until this one-time setup is done:

1. `npx eas-cli login`, create a project with the slug `fling` on [expo.dev](https://expo.dev) and copy its ID.
2. `gh variable set EAS_PROJECT_ID --body <project-id>`, and `gh secret set EXPO_TOKEN` with an
   [access token](https://expo.dev/settings/access-tokens).
3. Make the ID available to EAS builds: add `EAS_PROJECT_ID` to the project's `development` environment on
   expo.dev.
4. `EAS_PROJECT_ID=<project-id> npx eas-cli build --profile development --platform android`, register the
   keystore's SHA-1 in the dev Firebase project (see above) and install the build on the phone.

`.github/workflows/preview-web.yml` does the same for the web app: it comments an address that works in any browser.
It needs no setup, because it uses the service account that also deploys the web app. **These previews run against the
prod Firebase project:** you sign in with your real account and change real data. Changed rules and functions are not
deployed.

## Crash reports

The Android app reports crashes to Firebase Crashlytics, in the project of its variant: see the
[Firebase console](https://console.firebase.google.com/project/fling-list/crashlytics) for production. This covers
native crashes and uncaught JavaScript errors. Errors while rendering show a screen instead of closing the app, so
Crashlytics lists them as non-fatal. Reports contain no user ID. Most are only
sent the next time the app starts. Debug builds, including the development build, and the web app report nothing.

- `src/core/crashReporting.ts` installs the JavaScript error handler. Errors while rendering are reported by the
  `ErrorBoundary` in `src/app/_layout.tsx`.
- To try it out, build with `APP_VARIANT=development` and `npx expo run:android --variant release`, and throw an
  error outside of a `try`.

## Feedback

What users send from the app is in the collection `feedback` of the
[Firebase console](https://console.firebase.google.com/project/fling-list/firestore) for production.

To be notified about new feedback, create an empty document `maintainers/{uid}` there, with the `uid` of your account
from Authentication. The notification goes to every device on which you are signed in and have allowed notifications in
Pudding's settings.

## Notes

- **The previous Flutter app (0.11.x) keeps running on the same project `fling-list`**, as an app and on
  the web. The new app reads its data (`users`, `households/{id}/members`, `lists`, `templates`) only for the
  import (`src/legacy/`, specification 6.6) and never deletes it; it only adds `importedInto` to the old
  household. The indexes in `firestore.indexes.json` and the Cloud Functions in `us-central1` are only
  needed for the old app, the parts of `firestore.rules` marked “Legacy” for both.
- The app in the browser and the Firestore emulator test use `firebase`, pinned to an exact version. It must match the one
  that ships with `@react-native-firebase/app`, otherwise `@firebase/rules-unit-testing` loads two
  copies of the compat SDK.
- iOS is not set up (missing `GoogleService-Info.plist`, “Sign in with Apple” for the App Store).
