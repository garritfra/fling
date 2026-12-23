# Fling

Household app for Garrit and Lia: shared shopping list and recipes, later a meal plan.
Expo (React Native, TypeScript) + Firebase Auth/Firestore via `react-native-firebase`.

The specification is in [`docs/specification.md`](docs/specification.md).
**Roadmap steps 1 and 2** are implemented:

1. Shopping list with Google or email sign-in, household, people, invitation code, item catalog with free-form
   labels, lists as views of the shared shopping need (e.g. one per store), parser and
   offline support.
2. Recipes: write them by hand (a form that the keyboard leads you through) or import them by URL
   (schema.org JSON-LD) and review them, scale servings, cooking mode, add the ingredients
   of selected recipes to the shopping list.

Modules are turned on and off per household in the “Household” tab (`household.activeModules`).
Existing households have to activate “Recipes” there once; new ones have it from the start.

## Structure

```
index.ts                 Entry point: router and assistant functions
schema/                  Zod data model (single source of truth)
firestore.rules          Security rules
src/app/                 Routes (Expo Router), only thin re-exports
src/core/                Core: Firebase, sign-in, session, household, people, invitation
src/catalog/             Catalog (shared by all modules): items, labels, lists, item sheet
src/i18n/                UI texts in English and German
src/lib/                 Pure logic: parser, units, catalog matching, lists, starter content
src/modules/shopping/    Shopping list module (api.ts = public interface for other modules)
src/modules/recipes/     Recipes module: import, form, scaling, cooking mode, adding to the shopping list
src/assistant/           What assistants such as Gemini can do in the app (runs without the UI)
src/legacy/              Welcome and import of lists and templates from the Flutter app
src/modules/index.ts     Module registry (one tab per module, controlled by household.activeModules)
modules/fling-assistant/ Native Android module: offers src/assistant/ to the system as AppFunctions
test/unit/               Unit tests (vitest)
test/rules/              Security rules tests against the Firestore emulator
```

## Development

Requirements: Node 22, Java 25 (Firestore emulator), Android SDK for local builds
or an EAS account for cloud builds.

```bash
npm install
npm run typecheck && npm run lint
npm test                # Parser, units, lists, catalog matching, recipes
npm run test:rules      # Security rules in the emulator
npm run test:functions  # Cloud Functions in the emulator, needs `npm --prefix functions ci`
```

### Translations

The app is available in English and German. To add a text, add its key to both `src/i18n/en.ts` and
`src/i18n/de.ts`; the types enforce that both languages have every key. Code, comments and docs are
in English.

### Firebase projects

| Variant | `APP_VARIANT` | Firebase project | Android package | Configuration |
|---|---|---|---|---|
| development (default) | `development` | new `dev` project | `de.garritfra.fling.dev` | `firebase/dev/google-services.json` |
| production | `production` | `fling-list` | `de.garritfra.fling` | `firebase/prod/google-services.json` |

One-time setup for the **dev project**:

1. Create a Firebase project, create Firestore in **`europe-west3`** (cannot be changed later).
2. Authentication → enable Google and Email/Password as providers.
3. Register the Android app `de.garritfra.fling.dev`, enter the SHA-1 of the debug/EAS keystore
   (`npx eas-cli credentials` shows the EAS fingerprint).
4. Put `google-services.json` at `firebase/dev/google-services.json`.
5. Add `"dev": "<project-id>"` to `.firebaserc`. CI deploys the rules, indexes and functions to it on
   every push to `main`, see [`docs/deployment.md`](docs/deployment.md).

The web client ID for Google Sign-In is read automatically from the respective
`google-services.json` at build time (see `app.config.ts`).

### Running the app

The app needs a development build (native modules); Expo Go is not enough.

```bash
npx expo run:android          # build and install locally
npm start                     # Metro for the development build
```

### In the browser

```bash
npm run web                   # with the dev Firebase project, no device or build needed
```

The web app consists of the same screens. `metro.config.js` replaces `react-native-firebase` with the Firebase JS SDK;
the few other differences are in `.web.ts(x)` files next to the native ones, and `src/ui/layout.ts` decides how large
windows are used. Not available in the browser: push notifications, assistant functions and importing recipes from a
link (browsers do not let a website read the pages of another one). The page itself needs a connection to load; once it
is open, it also works offline.

CI deploys every push to `main` to [fling-list.web.app](https://fling-list.web.app).

### With the emulator

```bash
npm --prefix functions ci     # once
npm run emulators             # Auth, Firestore, Functions and Cloud Tasks, keeps its data in .emulator-data/
npm run start:emulator        # Metro; the app shows an "Emulator" badge
# In the browser instead of the development build: EXPO_PUBLIC_USE_EMULATOR=true npm run web
# Physical device instead of the Android emulator: EXPO_PUBLIC_EMULATOR_HOST=<IP of your computer>
```

Production builds ignore the switch. More in [`docs/deployment.md`](docs/deployment.md).

### Assistant functions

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

### Pull request previews

`.github/workflows/preview.yml` publishes the JavaScript of each pull request with EAS Update and comments
a QR code that opens it in the installed development build ("Fling (dev)", dev Firebase project). Changes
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

`.github/workflows/preview-web.yml` does the same for the web app: it comments an address that works in any browser,
also with the dev Firebase project. One-time setup:

1. `npx firebase init hosting:github --project dev` creates a service account. Store its key as the secret
   `FIREBASE_SERVICE_ACCOUNT_DEV` and discard the workflow files and changes to `firebase.json` the command makes.
2. Give the service account the role “Firebase Authentication Admin”, so that Google Sign-In is allowed on the
   addresses of the previews.
3. `gh variable set WEB_PREVIEWS --body true`

## Test APK

`.github/workflows/android-apk.yml` builds a signed production APK (64-bit ARM) for every push to `main` and
every version tag. Download it from the artifacts of the
[latest run](https://github.com/garritfra/fling/actions/workflows/android-apk.yml); GitHub deletes artifacts
after 90 days by default.

- The APK is signed with the upload key, the Play Store version with the Play app signing key. Android does not
  install one over the other: uninstall the Play Store version first.
- Google Sign-In needs the upload key's SHA-1 (shown in the summary of each run) to be registered for
  `de.garritfra.fling` in the Firebase project `fling-list`.

## Release (Google Play)

GitHub Actions builds and uploads the app with fastlane (`fastlane/Fastfile`). It is signed with the
upload key of the previous Flutter app; the key and Play credentials are in the repository's secrets.

1. Increase `version` in `package.json` (`npm version <version> --no-git-tag-version`) and `versionCode` in
   `app.config.ts`. Google Play accepts each `versionCode` only once.
2. Update `CHANGELOG.md` and commit with the name of the version.
3. `git tag -a v<version> -m "$(git shortlog <last tag>..HEAD)"` and `git push --follow-tags`.
4. Pushing the tag starts "Deploy to prod" (rules, indexes, Cloud Functions). Approve it on GitHub and wait
   for it to finish.
5. Upload to the beta track: `gh workflow run release-android.yml --ref v<version> -f lane=beta`
6. Test the beta, then release it to everyone:
   `gh workflow run release-android.yml --ref v<version> -f lane=promote_to_production`
7. Create a GitHub release with the version's changelog.

Google Sign-In only works if the SHA-1 of the Play app signing key is registered in the Firebase project
`fling-list` (it has been since 1.0.0). After that, `firebase/prod/google-services.json` must be
downloaded again.

The app icon is stored as SVG in `assets/icon-src/`; the PNGs in `assets/images/` are generated from it
with `rsvg-convert -w 1024 -h 1024`.

Security rules, indexes and Cloud Functions are deployed by GitHub Actions only: to the dev project on every
push to `main`, to `fling-list` for every version tag after approval. Stages, sign-in and the one-time
setup are described in [`docs/deployment.md`](docs/deployment.md).

EAS is not set up; `eas.json` only contains a profile for development builds. EAS Update
(hotfixes without the Play Store) is enabled in `app.config.ts` as soon as `EAS_PROJECT_ID` is set.

### Cloud Functions

The Cloud Functions in `functions/` report additions to the shopping list and delete households that everyone
has left. CI tests them (`npm run test:functions`) and deploys them together with the rules, see
[`docs/deployment.md`](docs/deployment.md).

They are a codebase of their own (`notifications`), so deploying them leaves the functions of the old app
alone. They need the Blaze plan and the Cloud Tasks API.

Households that were left before the functions could delete them need a one-time cleanup, after deploying. It
signs in with `gcloud auth application-default login`. The first command only lists the households, the second
one deletes them for good:

```sh
npm --prefix functions run delete-empty-households -- --project fling-list
npm --prefix functions run delete-empty-households -- --project fling-list --delete
```

## Crash reports

The Android app reports crashes to Firebase Crashlytics, in the project of its variant: see the
[Firebase console](https://console.firebase.google.com/project/fling-list/crashlytics) for production. This covers
native crashes and uncaught JavaScript errors. Reports contain no user ID. Most are only
sent the next time the app starts. Debug builds, including the development build, and the web app report nothing.

- `src/core/crashReporting.ts` installs the JavaScript error handler. Errors while rendering reach it through the
  `ErrorBoundary` in `src/app/_layout.tsx`.
- To try it out, build with `APP_VARIANT=development` and `npx expo run:android --variant release`, and throw an
  error outside of a `try`.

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
