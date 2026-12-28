# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic
Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- Entries on the lists that are not for shopping can have a due date. What is due first is at the top, and overdue entries are red. While you type a new entry, tap the calendar icon, or open an existing one
- The Android app reminds everyone who uses the list at 8 in the morning when something is due. Android's settings have a separate switch for this
- Below its title, the shopping list says if something is due on the other lists, and so does each list when you switch
- Notes for entries on all lists. On the shopping list, type them in parentheses or after a comma, e.g. “Avocado (but not the expensive one)”; before, this text was lost. Or tap an entry and add a note there. It appears below the name, in the widget and when you send entries as text
- Move entries from one list to another, e.g. from the shopping list to a list you share with friends, and back. Select them and tap “Move”, or open a single one. “Keep on …” copies them instead. The name, the amount and the note go along
- Savings: keep track of your accounts and what the money in them is for. See how far each goal is, when you will probably reach it, what is still free, and what is left to do this month. Split goals in any ratio, e.g. half each or a third and two thirds, and see how far each person is. All amounts can be changed at any time, like in a spreadsheet, and everything can be undone. Turn it on in the Household tab; all members see all amounts

### Changed

- “Put all back” removes the due dates, so that a list you use again is not overdue right away. Undo brings them back

### Fixed

- “Milch 3,5 %” is no longer cut off at the decimal comma
- Long names of actions for selected entries are no longer cut off on small phones

## v1.5.0 (2026-12-27)

### Added

- A widget for the Android home screen shows the shopping list or another list. Check entries off, add new ones and switch lists without opening the app. A second tap takes a check mark back
- Lists for everything that is not shopping, e.g. to-dos or packing lists. Tap the title “Shopping list” to switch between lists or create one. Entries are plain text, and “Put all back” lets you use a list again
- Share one of these lists with people outside your household. All they need is the link and a name, no account and no app. They can add entries, check them off and change their own; the rest of your household stays private. You can remove someone, turn off the link or stop sharing at any time
- Lists that others share with you are next to your own. Whoever starts without an account can create one later and keeps their lists and entries
- In the browser, each list has its own address: reloading stays on the list, and the tab shows its name
- New households start with a label “Other” for items that fit nowhere else. In an existing household, create it like any other label and add it to your shops
- After sorting items into labels, Fling says how many you have sorted and how many are left
- Checking off entries with a tap on the circle can be undone, also several at once. This works on all lists
- While you type on the shopping list, Fling suggests items also for typing mistakes and says what is already on the list. After adding, it confirms what was added

### Changed

- The “Shopping” tab is now called “Lists”, and what used to be lists, such as “Supermarket”, are now called shops. They work as before
- “Skip” is now called “Later” when sorting items into labels, and the progress bar only counts items you have sorted
- Error messages say what went wrong: no connection, no access, an overloaded server or an error in Fling. Before, sharing, inviting and joining always blamed the internet connection
- All dialogs close the same way: with the X, by tapping outside or with back. “Done” and “Cancel” are gone where they did the same
- Back in a dialog with several steps goes to the previous step
- Closing a dialog with unsaved changes asks first
- Withdrawing an invitation can be undone
- The circle for checking off is easier to hit: the whole start of the row reacts

### Fixed

- Sharing a recipe with a link works in the Android app. It always failed and asked for an internet connection
- Editing a recipe, or undoing a deletion, no longer loses details that were added with a newer version of the app
- Joining another household no longer discards your own one if a recipe you imported there is still waiting for its review
- Closing the export of several recipes without exporting keeps the selection
- Screen readers say which entry a circle on a list belongs to and, in the browser, whether it is checked off
- The welcome says where to find the import of old lists later: in the settings

## v1.4.0 (2026-12-26)

### Added

- Share a recipe with a link. It opens for everyone, without an account: with adjustable servings, ingredients to tick off, and a button to save it in Fling. You can stop sharing at any time. For recipes from another website, the page shows the ingredients and leads there for the preparation
- Invite others with a link or a QR code. They see who invites them, and the invitation waits for them until they have installed the app and signed in. A short code to type in is still there
- Links to recipes and invitations open directly in the Android app
- Share a link or text from another Android app with Fling to import a recipe
- Send selected items of the shopping list as text
- Import recipes from copied text and files, not only from a link: RecipeMD, schema.org JSON and whole collections from Nextcloud Cookbook or Paprika. This also works in the browser. A collection is reviewed as one list that shows what is new and what you already have
- Share a recipe as text or as a file, and export several at once as a `.zip` for other recipe apps, for your notes or as a backup
- Tap an ingredient of a recipe to tick it off while you cook
- Each step of a recipe shows the ingredients it needs with their amounts, for the chosen number of servings
- A recipe without steps offers to add them
- Give feedback directly in the app, at the end of each tab or in the settings, without a GitHub account and also offline. It is anonymous unless you allow a reply by email
- When a recipe page cannot be imported, send its link with one tap so that we can support it
- Read in the app what happens to your data: the privacy policy is in the settings and linked where you sign in. It is also at [fling-list.web.app/privacy](https://fling-list.web.app/privacy)
- Put items on the shopping list right from the “Items” tab with “+”. Items that are already on it have a check mark
- The search in “Items” recognizes typing mistakes and says under which other name it found an item

### Changed

- The recipe page is tidier: ingredients in one list with the servings next to them, and the name stays visible while scrolling. Large windows show ingredients and steps side by side
- The form for adding and editing a recipe looks like the recipe itself: ingredients and numbered steps are plain lines that you can reorder, and time, source, note and image come at the end. “Save” is always in reach at the top
- Scaled amounts are rounded to what you can measure, e.g. “440 g” instead of “438 g” and “5¼ tbsp” instead of “5.25 tbsp”. The page shows how many servings the recipe was written for
- The labels and pantry setting of an ingredient's item are now under “⋮” → “Item settings”, or a long press away, instead of a tap
- “Items” is sorted by label instead of alphabetically, and more items fit on the screen. Large windows show the opened item next to the list
- An item looks the same wherever you open it: its place on the shopping list, labels, other names, pantry and recipes at a glance. Renaming, merging and deleting are under “⋮”
- “Sort into labels” takes one tap per item
- When merging duplicates, the item you opened now stays, instead of the one you choose
- “Shop” is now called “Add to list”, and “Cooking mode” “Start cooking”
- The app starts faster, and selecting, searching and typing react faster with many items or recipes
- The Android app is smaller

### Fixed

- After an unexpected error, the app offers to try again instead of showing an empty screen
- Opening the items of a label from “Labels” shows which filter is active
- Cooking mode no longer lists ingredients that only sound similar, e.g. tomato paste in the step with the canned tomatoes
- Pasting a list of ingredients into a recipe adds each line as its own ingredient instead of one long one. Pasted steps work the same way
- A recipe time typed as “1:15” is saved as 1 h 15 min instead of 1 h 55 min

## v1.3.0 (2026-12-23)

### Added

- Create an account with email and password, for everyone without a Google account. A link sent by email confirms the address. Existing accounts do not have to confirm theirs
- Fling is back in the browser, for everyone without an Android phone: [fling-list.web.app](https://fling-list.web.app). Large windows show a sidebar and dialogs. Notifications and importing recipes from a link are only available in the Android app
- Get a notification when others add something to the shopping list. Several additions in a row are reported together (#723)
- Items that others have added since you last looked at the shopping list are marked “New” (#723)
- Assistants on the phone can use Fling, on Android 16 and later: add, read and check off shopping items, find and read recipes, and add the ingredients of a recipe to the shopping list. Gemini needs to support this on your device; Google is still rolling it out (#724)
- The shopping list suggests items of the household while you type. Tap one to add it, including the amount typed so far (#691)
- Select several shopping list entries, items, recipes, labels or lists at once: long-press an entry or tap “Select”. Then delete them together, check off entries, change the labels and pantry setting of items, merge items or labels, or put recipes on the shopping list (#721)
- Undo after deleting and after bulk changes (#695)
- “⋮” menu on labels, lists and recipes with everything you can do with them
- Merge duplicate labels. Renaming an item or label to a name that is already taken offers to merge the two
- Sort your lists by hand
- Move a shopping list entry to a different item if it was matched wrongly
- Remove the image of a recipe, and remove ingredient lines with a tap
- Withdraw an invitation code
- The Android app reports crashes to Firebase Crashlytics, so that they can be fixed. The reports are not linked to an account

### Changed

- The Household tab is tidier and only about the open household: its people, modules, renaming and leaving. Tap the household's name to switch, create or join one. “Add someone” invites with a code or adds a guest without the app
- Language, notifications, account, feedback and the import from the old app moved to a new Settings screen, behind the gear icon in the Household tab
- Tapping an entry on the shopping list shows its amounts first, then the item's labels, where a new label can be created too. “Check off” replaces “Done”, and the actions say what they do: “Change item” is now “Assign to a different item”, and the item's other settings are a step away under “Item details”

### Fixed

- An open invitation code stays visible after restarting the app, so it can still be shared or withdrawn
- When the last member leaves a household, its lists, recipes and people are really deleted instead of only hidden (#60)
- Signing in with a method that is turned off shows a clear message in the app's language instead of a technical error
- The app reacts to taps right away, e.g. when selecting labels, checking off items or switching lists. With many items, this could take up to a second

## v1.2.0 (2026-12-22)

### Added

- Manage the people in a household: tap a person in the household tab to rename or remove them. Admins can remove members and appoint other admins; in existing households, the longest-standing member is admin (#692)
- Sign in with the email and password from v0.11.x, including password reset. Google sign-in is still available
- Delete your account and its data in the household tab
- Multiple households, e.g. one for a trip with friends: create, switch and leave them in the household tab. With more than one, the shopping list shows which one is active (#693)
- The app is available in English and German. Switch the language in the household tab (#697)
- Dark mode: the app follows the system theme (#696)

### Changed

- People who have left a household are no longer listed in it. Their entries keep their name
- An invitation code stops working when the person who created it leaves or is removed
- Joining a household with a code no longer makes you leave your current one
- With several households, the import from v0.11.x names the household it imports into, and the one of yours that already has the data

## v1.1.0 (2026-12-22)

### Added

- Import from v0.11.x: lists become labels and lists, open items go on the shopping list, templates become recipes. The old data stays untouched
- One-time welcome that introduces the new app and offers the import. It is also available in the household tab

### Fixed

- After the first sign-in, changes to people, labels and lists only showed up after restarting the app

## v1.0.0 (2026-12-22)

Fling is a new app: rewritten from Flutter to Expo (React Native) for a shared household.

### Added

- Shared shopping list per household, usable offline. Quantities of the same article are summed up
- Article catalog with free labels, and lists as views on the shared shopping need (e.g. one per store)
- Recipes: write them by hand or import them from a URL, scale portions, cooking mode, put ingredients on the shopping list
- People in the household, including guests without an account; invite others with a code
- Feedback button that opens a prefilled GitHub issue

### Changed

- Sign-in is Google only. Email and password accounts keep working in v0.11.x, but not in this version
- Lists and templates from v0.11.x are not carried over. They stay available in v0.11.x and on the web

### Removed

- Cloud Functions and the web app are no longer developed in this repository. What is deployed keeps running for v0.11.x

## v0.11.1 (2026-05-05)

### Fixed

- Bump Android Gradle Plugin 8.7.3 → 8.9.1. Required by `androidx.core:core:1.17.0`, `androidx.core:core-ktx:1.17.0` and `androidx.browser:browser:1.9.0` (transitive dependencies of Flutter plugins); the v0.11.0 Play Store deploy failed at `:app:checkReleaseAarMetadata` because the project still pinned AGP 8.7.3.

## v0.11.0 (2026-05-05)

### Added

- Phase 1 Slice 1 — `GET /v1/me` and `PATCH /v1/me` end-to-end ([#543](https://github.com/garritfra/fling/pull/543)):
  - Backend: `RequestContext`, structured logger, `AppError` hierarchy + Hono error handler, `requestId` middleware, Firebase ID-token auth middleware, and a `me` feature slice (`schemas`, `repo`, `service`, `routes`, `events`); `/v1/openapi.json` served unauthenticated
  - Flutter: Riverpod-based `features/me` read path; `ProviderScope` bootstrap
  - Tooling: `CONTRIBUTING.md` with local dev / emulator / API testing / migrations workflow; backend tests now run under the Firebase emulator in CI; hosting emulator moved to port 5050 (5000 conflicts with AirPlay)

### Reverted

- Revert tab layout for lists ([#511](https://github.com/garritfra/fling/pull/511))

### Infrastructure

Phase 0 of the rewrite — foundation work, no user-facing changes ([#540](https://github.com/garritfra/fling/pull/540)):

- **Backend (Hono API):** empty v1 API behind `/v1/healthz` with OpenAPI spec; `openapi:generate` script and committed baseline; idempotent migration runner with `000-initial` baseline
- **Flutter:** added `riverpod`, `freezed`, `go_router`, `connectivity`, `shared_preferences` deps and scaffold; generated `dart-dio` client from OpenAPI
- **Slice scaffolding:** `core/` and `features/` directories under `functions/`
- **Lint / boundaries:** backend boundary rules (no cross-feature, no core→feature); inner-feature boundary rules now actually fire; grep-based Flutter import-boundary check (CI-portable)
- **Rules / Firestore:** baseline `firestore.rules` mirroring current behaviour; Phase-0 carve-out documented and tested; Vitest rules tests against the emulator
- **CI / ops:** unified `ci.yml` (backend, flutter, contracts, deploy); tolerate pre-existing info-level analyzer findings; `scripts/snapshot-prod.sh` for pre-merge rollback snapshots, preserving all 5 live composite indexes via REST API; `scripts/dev.sh` for the Firebase emulator suite
- **Toolchain:** Node 20, TypeScript 5, normalised ESLint config in `functions/`
- **Docs:** rewrite design spec, migration status tracker, Phase 0 plan (closed — prod deploy + smoke verified)

### Maintenance

- Change Dependabot update schedule to monthly
- Bump `firebase-admin` from 13.5.0 to 13.7.0 in /functions ([#444](https://github.com/garritfra/fling/pull/444), [#485](https://github.com/garritfra/fling/pull/485), [#498](https://github.com/garritfra/fling/pull/498))
- Bump `fast-xml-parser` from 5.3.4 to 5.7.1 in /functions ([#492](https://github.com/garritfra/fling/pull/492), [#496](https://github.com/garritfra/fling/pull/496), [#507](https://github.com/garritfra/fling/pull/507), [#509](https://github.com/garritfra/fling/pull/509), [#538](https://github.com/garritfra/fling/pull/538))
- Bump `protobufjs` from 7.4.0 to 7.5.5 in /functions ([#537](https://github.com/garritfra/fling/pull/537))
- Bump `lodash` from 4.17.21 to 4.18.1 in /functions ([#476](https://github.com/garritfra/fling/pull/476), [#533](https://github.com/garritfra/fling/pull/533))
- Bump `node-forge` from 1.3.1 to 1.4.0 in /functions ([#452](https://github.com/garritfra/fling/pull/452), [#520](https://github.com/garritfra/fling/pull/520))
- Bump `js-yaml` from 3.14.1 to 3.14.2 in /functions ([#447](https://github.com/garritfra/fling/pull/447))
- Bump `path-to-regexp` from 0.1.12 to 0.1.13 in /functions ([#526](https://github.com/garritfra/fling/pull/526))
- Bump `picomatch` from 2.3.1 to 2.3.2 in /functions ([#519](https://github.com/garritfra/fling/pull/519))
- Bump `flatted` from 3.2.7 to 3.4.2 in /functions ([#508](https://github.com/garritfra/fling/pull/508))
- Bump `brace-expansion` in /functions ([#528](https://github.com/garritfra/fling/pull/528))
- Bump `minimatch`, `qs`, `express`, `jws`, `@google-cloud/storage` in /functions ([#454](https://github.com/garritfra/fling/pull/454), [#468](https://github.com/garritfra/fling/pull/468), [#484](https://github.com/garritfra/fling/pull/484), [#495](https://github.com/garritfra/fling/pull/495))
- Bump `typescript` from 5.9.3 to 6.0.2 in /functions ([#521](https://github.com/garritfra/fling/pull/521))
- Bump `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` in /functions ([#504](https://github.com/garritfra/fling/pull/504), [#505](https://github.com/garritfra/fling/pull/505), [#515](https://github.com/garritfra/fling/pull/515), [#524](https://github.com/garritfra/fling/pull/524), [#530](https://github.com/garritfra/fling/pull/530), [#535](https://github.com/garritfra/fling/pull/535), [#536](https://github.com/garritfra/fling/pull/536))
- Bump `cupertino_icons` from 1.0.8 to 1.0.9 ([#525](https://github.com/garritfra/fling/pull/525))
- Bump `org.jetbrains.kotlin.android` in /android ([#465](https://github.com/garritfra/fling/pull/465), [#488](https://github.com/garritfra/fling/pull/488), [#516](https://github.com/garritfra/fling/pull/516), [#552](https://github.com/garritfra/fling/pull/552))
- Bump `gradle-wrapper` from 9.1.0 to 9.4.1 in /android ([#483](https://github.com/garritfra/fling/pull/483), [#502](https://github.com/garritfra/fling/pull/502), [#517](https://github.com/garritfra/fling/pull/517))
- Bump `aws-sdk-s3` from 1.141.0 to 1.208.0 in /android ([#462](https://github.com/garritfra/fling/pull/462))
- Bump `faraday` from 1.10.3 to 1.10.5 in /android ([#489](https://github.com/garritfra/fling/pull/489))
- Bump `actions/upload-artifact` from 4 to 7 ([#442](https://github.com/garritfra/fling/pull/442), [#459](https://github.com/garritfra/fling/pull/459), [#499](https://github.com/garritfra/fling/pull/499))
- Bump `actions/checkout` from 5.0.0 to 6.0.2 ([#456](https://github.com/garritfra/fling/pull/456), [#480](https://github.com/garritfra/fling/pull/480))
- Bump `actions/setup-node` from 4 to 6 ([#547](https://github.com/garritfra/fling/pull/547))
- Bump `ruby/setup-ruby` from 1.266.0 to 1.306.0 ([#443](https://github.com/garritfra/fling/pull/443), [#450](https://github.com/garritfra/fling/pull/450), [#457](https://github.com/garritfra/fling/pull/457), [#461](https://github.com/garritfra/fling/pull/461), [#470](https://github.com/garritfra/fling/pull/470), [#474](https://github.com/garritfra/fling/pull/474), [#478](https://github.com/garritfra/fling/pull/478), [#482](https://github.com/garritfra/fling/pull/482), [#487](https://github.com/garritfra/fling/pull/487), [#501](https://github.com/garritfra/fling/pull/501), [#506](https://github.com/garritfra/fling/pull/506), [#514](https://github.com/garritfra/fling/pull/514), [#522](https://github.com/garritfra/fling/pull/522), [#534](https://github.com/garritfra/fling/pull/534), [#548](https://github.com/garritfra/fling/pull/548))

## v0.10.2 (2025-10-31)

### Fixed

- Fix text input field being obscured by navigation bar on Android
- Fix Firebase Functions build by updating import to use v1 API compatibility layer

## v0.10.1 (2025-10-22)

### Fixed

- Sort templates by name ([#429](https://github.com/garritfra/fling/pull/429))

### Maintenance

- Update flutter and gradle versions ([#428](https://github.com/garritfra/fling/pull/428))
- Bump typescript from 5.8.3 to 5.9.3 in /functions ([#426](https://github.com/garritfra/fling/pull/426))
- Bump ruby/setup-ruby from 1.247.0 to 1.265.0 ([#427](https://github.com/garritfra/fling/pull/427), [#425](https://github.com/garritfra/fling/pull/425), [#424](https://github.com/garritfra/fling/pull/424), [#417](https://github.com/garritfra/fling/pull/417))
- Bump rexml from 3.3.9 to 3.4.2 in /android ([#423](https://github.com/garritfra/fling/pull/423))
- Bump actions/setup-java from 4 to 5 ([#414](https://github.com/garritfra/fling/pull/414))
- Bump actions/checkout from 4.2.2 to 5.0.0 ([#410](https://github.com/garritfra/fling/pull/410))
- Bump form-data to 2.5.5 in /functions ([#400](https://github.com/garritfra/fling/pull/400))

## v0.10.0 (2025-03-12)

### Added

- Tag functionality for improved organization 
  - Add tags to lists ([0778444](https://github.com/garritfra/fling/commit/0778444))
  - Add tags to templates ([71212ab](https://github.com/garritfra/fling/commit/71212ab))

### Maintenance

- Bump firebase-admin from 12.2.0 to 13.1.0 in /functions
- Bump typescript from 5.5.2 to 5.7.3 in /functions
- Bump actions/checkout from 4.1.7 to 4.2.2
- Bump ruby/setup-ruby from 1.187.0 to 1.221.0
- Bump flutter_launcher_icons from 0.13.1 to 0.14.3
- Bump url_launcher from 6.3.0 to 6.3.1
- Bump kotlin_version from 1.9.24 to 2.0.21 in /android
- Bump eslint-plugin-import from 2.30.0 to 2.31.0 in /functions
- Bump webrick from 1.8.1 to 1.8.2 in /android
- Bump rexml from 3.2.8 to 3.3.9 in /android

## v0.9.0 (2024-07-20)

### Added

- Manage and apply templates to lists ([#255](https://github.com/garritfra/fling/pull/255))
- Keep text field active after adding a new item ([#256](https://github.com/garritfra/fling/pull/256))

## v0.8.5 (2024-07-16)

### Maintenance

- Bump dart SDK from 3.1.0 to 3.22.2

## v0.8.4 (2024-07-16)

### Maintenance

- Fix linter warnings
- Bump cloud_firestore from 4.13.6 to 4.15.8
- Bump cloud_functions from 4.5.8 to 4.6.8
- Bump cupertino_icons from 1.0.6 to 1.0.8
- Bump dynamic_color from 1.6.8 to 1.7.0
- Bump firebase_auth from 4.15.3 to 4.17.8
- Bump firebase_core from 2.24.2 to 2.25.4
- Bump firebase_crashlytics from 3.4.8 to 3.4.18
- Bump firebase_ui_auth from 1.11.0 to 1.14.0
- Bump provider from 6.1.1 to 6.1.2
- Bump url_launcher from 6.2.2 to 6.3.0

## v0.8.3 (2023-12-20)

### Added

- Web Deployment ([#119](https://github.com/garritfra/fling/pull/119))
- Display example input in user invite dialog ([#124](https://github.com/garritfra/fling/pull/124))

### Maintenance

- Minor architecture refactorings ([#126](https://github.com/garritfra/fling/pull/126))

## v0.8.2 (2023-12-16)

### Added

- Added an delete account button to the info menu ([#102](https://github.com/garritfra/fling/pull/102))

### Maintenance

- Fix linter warnings
- Bump dart SDK from 2.19.6 to 3.1.0
- Bump cloud_firestore from 4.5.2 to 4.13.6
- Bump cloud_functions from 4.1.1 to 4.5.8
- Bump cupertino_icons from 1.0.5 to 1.0.6
- Bump dart SDK version from 2.19.6 to 3.1.0
- Bump dynamic_color from 1.6.3 to 1.6.8
- Bump firebase-functions from 3.18.0 to 4.5.0 in /functions
- Bump firebase_auth from 4.4.2 to 4.15.3
- Bump firebase_core from 2.10.0 to 2.24.2
- Bump firebase_crashlytics from 3.1.1 to 3.4.8
- Bump firebase_ui_auth from 1.2.2 to 1.11.0
- Bump package_info_plus from 3.1.0 to 5.0.1
- Bump protobufjs and google-gax in /functions
- Bump provider from 6.0.5 to 6.1.1
- Bump semver from 7.3.8 to 7.5.3 in /functions
- Bump url_launcher from 6.1.10 to 6.2.2
- Bump word-wrap from 1.2.3 to 1.2.4 in /functions

## v0.8.1 (2023-04-19)

### Added

- Confirm if checked items should be deleted

### Maintenance

- Bump dart SDK from 2.18.5 to 2.19.6
- Bump cloud_firestore from 4.4.3 to 4.5.2
- Bump cloud_functions from 4.0.11 to 4.1.1
- Bump cupertino_icons from 1.0.2 to 1.0.5
- Bump dynamic_color from 1.5.4 to 1.6.3
- Bump firebase_auth from 4.2.6 to 4.4.2
- Bump firebase_core from 2.4.0 to 2.10.0
- Bump firebase_crashlytics from 3.0.15 to 3.1.1
- Bump firebase_ui_auth from 1.1.14 to 1.2.2
- Bump package_info_plus from 3.0.3 to 3.1.0
- Bump flutter_launcher_icons from 0.11.0 to 0.13.1

## v0.8.0 (2023-03-05)

### Added

- Links to changelog and issue tracker

### Changed

- Respect dynamic system color theme ([#62](https://github.com/garritfra/fling/pull/62))
- Improved onboarding experience

## v0.7.0 (2023-03-05)

### Added

- Ability to delete lists ([#58](https://github.com/garritfra/fling/pull/58))
- Ability to leave households ([#61](https://github.com/garritfra/fling/pull/61))

### Maintenance

- Bump cloud_functions from 4.0.8 to 4.4.3
- Bump firebase_auth from 4.2.5 to 4.2.6
- Bump firebase_crashlytics from 3.0.9 to 3.0.15
- Bump firebase_ui_auth from 1.1.7 to 1.1.14
- Bump package_info_plus from 3.0.2 to 3.0.3

## v0.6.3 (2023-01-03)

### Improvements

- Bump firebase_ui_auth from 1.1.6 to 1.1.7
- Bump firebase_auth from 4.2.4 to 4.2.5

## v0.6.2 (2023-01-03)

### Improvements

- Added `com.google.android.gms.permission.AD_ID` permission to android manifest
to prepare app for Android 13

## v0.6.1 (2023-01-01)

### Fixes

- Fixed app not starting if user is logged out
- Fixed household switcher for new accounts

## v0.6.0 (2022-12-31)

### Improvements

- Info and license dialog
- Ability to add lists to household
- Invite users to household

### Fixes

- Fixed crashes for newly created accounts

## v0.5.1 (2022-12-28)

### Improvements

- Ability to create and switch households

## v0.5.0 (2022-12-22)

### Improvements

- Localize texts
- Login after account creation
- Respect system theme preferences
- Switch to Material You design guidelines

## v0.4.1 (2022-12-12)

### Improvements

- Items in a list can now be edited ([92ad451](https://github.com/garritfra/fling/commit/92ad45193e7395b375b25c408a147d0c31f4ab9d))

## v0.4.0 (2022-12-12)

### Improvements

- Initial introduction of user management (still in development)
