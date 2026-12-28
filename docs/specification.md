# Household app: specification

As of December 27, 2026

## 1. Goal and scope

A cross-platform household management app for two people (Garrit and Lia), with a shared shopping list, recipes and a meal plan. More modules can be added later.

- Built for our own household. SaaS is a possible later stage, but not a goal. Others are welcome to use Fling, and it should spread by being useful to share (see 6.8), not by advertising.
- The **household** is the central unit from the start: every piece of data belongs to exactly one household.
- Shopping happens in several stores: there is one shared shopping need; shops such as “Supermarket”, “dm” or “Hornbach” are views of it.
- Guiding principle: **as simple as possible**. No additional service in the core.

### Definition of offline

In a supermarket without reception, the following must work: reading the list, checking off entries, adding entries. Everything syncs as soon as there is a connection again. Conflicts are resolved per field, last write wins.

## 2. Non-goals

Deliberately not part of the project (until further notice):

- SaaS features: billing, admin interfaces
- CRDTs or a custom sync engine
- Pantry management with stock levels and quantities
- Purchase predictions, price comparisons
- Nutritional values, difficulty levels, timers per step
- Fixed meal slots (breakfast/lunch/dinner)
- A global food database
- Automatic assignment of labels or pantry status (label suggestions are a possible later stage)
- Assigned people, recurring entries and templates for the lists that are not for shopping, lists that only some members can see, and sharing the shopping list outside of the household (see 6.9)
- Due dates on the shopping list (see 6.9)
- Recipes invented freely by AI
- A plugin system with dynamically loaded modules
- Rewards for inviting others, public profiles, ratings or a feed of recipes
- Cloud Storage in the MVP. Cloud Functions are only used for push notifications (see 6.2), for deleting households without members (see 6.1) and for the public pages and the links of lists (see 6.8)

## 3. Architecture decisions

| Topic | Decision | Rationale |
|---|---|---|
| Client | Expo (React Native) with TypeScript, development build | One language for app and schema, Android/iOS/web possible |
| UI language | English and German; texts live in `src/i18n/en.ts` and `src/i18n/de.ts` | The device language is the default, the choice is stored per device (see 6.1) |
| Backend | Firebase: Auth + Firestore | Offline cache, write queue and realtime built in, no additional service |
| Firebase SDK | `react-native-firebase`, in the browser the Firebase JS SDK | The web SDK has no real offline persistence in React Native, but it does in browsers. Both have the same functions, so the code is shared |
| Web app | The same screens with `react-native-web`, on Firebase Hosting | For people without Android and for trying out changes without a release. Differences stay in `.web` files and shared components |
| Sign-in | Google Sign-In, or email and password with a confirmed address | With Google, no password is needed. Email is for people without a Google account and for accounts from the Flutter app (see 6.1) |
| Firestore region | `europe-west3` (Frankfurt) | **Cannot be changed later** |
| Plan | Spark (free) | No need for Functions or Storage in the MVP |
| Environments | Two projects: `dev` and `prod`, Firebase Emulator locally | No testing on the list in productive use |
| Crash reports | Firebase Crashlytics, only in release builds of the Android app and without a user ID | Part of Firebase, free, no additional service |
| Recipe format | schema.org/Recipe plus a documented extension | Established standard, recipe sites already provide it |
| Schema definition | Once in Zod, JSON Schema generated from it | One source of truth for the app, n8n and LLM output |
| AI/automation | n8n as an optional supplier | The app is fully functional without n8n |
| Widget | Drawn natively (`RemoteViews`), the logic stays in TypeScript | Android draws widgets in the launcher, where React Native cannot run. A native copy is there right away, and the rules of the lists exist only once |
| Distribution | Google Play, beta track, then production; built with GitHub Actions and fastlane | Normal installation and automatic updates; the same path and the same keys as for the Flutter app. EAS Update for quick hotfixes is prepared but not set up |

## 4. Ground rules

These rules apply to the core and every module:

1. **Everything lives under `households/{householdId}/`.** No data across households except invitations, recipes and lists shared by link (see 6.8 and 6.9) and feedback to the developers.
   Feedback contains nothing from the household. A shared recipe is a copy that says nothing about it. A shared list stays in its household, and others get access to it alone.
2. **Entries are appended, totals and states are computed.** Amounts on the shopping list, balances and progress are never stored as a jointly edited field. New documents never collide offline.
3. **Modules refer to people (`personId`), never directly to accounts (`uid`).** The only exception: whoever joined a shared list by link is no person of the household. Their entries carry the `uid` they first joined with (see 6.9).
4. **Modules do not change data of other modules.** The only exception: the shopping list provides a defined function for adding entries, which recipes and the meal plan use (see 6.2).
   The one-time import from the old app (see 6.6) is not a module and creates items, entries and recipes directly.
5. **Everything that comes from outside (link, text or file import, n8n) is reviewed before it is saved.** It starts as a draft, except for a file or text with several recipes: these share one review and are then saved directly, with undo (see 6.3). Anything created by hand and the user's own templates from the old app are saved directly, as is what the user asks an assistant to add (see 6.7) and a recipe shared by link, which is shown in full before (see 6.8).

## 5. Data model (Firestore)

### Overview

```
households/{householdId}
  people/{personId}
  ingredients/{ingredientId}
  labels/{labelId}
  lists/{listId}
  shoppingItems/{itemId}
  checklists/{checklistId}
  checklistItems/{itemId}
  recipes/{recipeId}
  recipeDrafts/{draftId}
  savingsAccounts/{accountId}      // see savings.md
  savingsGoals/{goalId}
  savingsEntries/{entryId}
  mealPlanEntries/{entryId}
  private/integration
invites/{code}                   // the ID is a short code or the long token of a link
sharedRecipes/{id}               // public page of a recipe (see 6.8)
sharedRecipes/{id}/private/owner // householdId and recipeId, only for members
listLinks/{token}                // where the link of a list leads (see 6.9)
feedback/{id}                    // feedback to the developers (see 6.1)
stats/{YYYY-MM}                  // how many links were created and used (see 6.8), only for the Cloud Functions
maintainers/{uid}                // who is notified about feedback, created by hand, only for the Cloud Functions
users/{uid}/devices/{token}      // devices for push notifications: language, timeZone, updatedAt
shoppingBursts/{householdId}     // additions not reported yet, only for the Cloud Functions
```

### Types

```ts
type Unit =
  | 'g' | 'kg' | 'ml' | 'l'
  | 'stk' | 'bund' | 'dose' | 'packung'
  | 'el' | 'tl' | 'prise';

// Conversion only within one dimension:
// Mass: g <-> kg, volume: ml <-> l. All other units are never converted.
// Stored in the base unit (g, ml), displayed with sensible rounding (1500 g -> 1.5 kg).

interface Household {
  name: string;
  memberUids: string[];        // access, basis of the security rules
  adminUids?: string[];        // who may remove members and appoint admins (see 6.1)
  activeModules: string[];     // e.g. ['shopping', 'recipes', 'savings']
  labelsSeeded?: boolean;      // the initial state of labels and shops is in place (see 6.2)
  deletedAt?: Timestamp;       // set when the last member leaves, until a Cloud Function deletes the household
  createdAt: Timestamp;
}

interface Person {
  displayName: string;
  uid?: string;                // linked account; missing for guests without the app
  removedAt?: Timestamp;       // soft delete of a guest, their entries keep their name
}

interface Label {
  name: string;
  createdAt: Timestamp;
}

interface List {               // in the UI: "shop"
  name: string;
  labelIds: string[];          // labels of this shop in walking order
  createdAt: Timestamp;
}
// lists/all is built in: it always contains all labels, labelIds only sets the order.

interface Ingredient {         // in the UI: "item"
  name: string;
  nameNormalized: string;      // lowercase, trimmed, for matching
  aliases: string[];           // normalized
  labelIds: string[];          // any number, empty = "No label"
  defaultUnit?: Unit;
  pantryStaple: boolean;       // pantry: deselected in the review step before the shopping list
}

type ShoppingSource =
  | { type: 'manual' }
  | { type: 'recipe'; recipeId: string }
  | { type: 'mealPlan'; mealPlanEntryId: string; recipeId: string };

interface ShoppingItem {
  ingredientId: string;
  amount?: number;             // in the base unit; optional ("bread" without an amount is valid)
  unit?: Unit;
  note?: string;               // for this entry only, not for the item
  source: ShoppingSource;
  checkedAt?: Timestamp | null;
  checkedBy?: string;          // personId
  createdAt: Timestamp;
  createdBy: string;           // personId
  restored?: boolean;          // brought back with “Undo”: neither reported nor marked as new
}

interface Checklist {          // in the UI: "list" (see 6.9)
  name: string;
  createdAt: Timestamp;
  share?: ListShare;           // stays after sharing has ended, for the names in the entries
}

interface ListShare {
  householdId: string;         // guests find the list with a query across households
  sharedBy: string;            // personId
  link?: string;               // token; missing if nobody else can join
  members: Record<string, string>;     // personId -> name, because guests cannot read the people
  guests: Record<string, ListGuest>;   // by uid, also those who no longer have access
  guestUids: string[];         // who has access, basis of the security rules
}

interface ListGuest {
  id: string;                  // the uid they first joined with; the same on all of their devices
  name: string;
  account: boolean;            // false: only gave a name
  link: string;                // the link they joined with
  handover?: string;           // key with which their new account can take their place
  from?: string;               // the uid whose place this account took, with that key
  key?: string;
}

interface ChecklistItem {
  checklistId: string;
  text: string;                // as typed, nothing is recognized in it
  note?: string;
  dueOn?: string;              // 'YYYY-MM-DD', a day without a time or time zone
  checkedAt?: Timestamp | null;
  checkedBy?: string;          // personId
  createdAt: Timestamp;
  createdBy: string;           // personId
  restored?: boolean;          // as in ShoppingItem
}

type MealPlanStatus = 'suggested' | 'planned' | 'transferred' | 'cooked';

interface MealPlanEntry {
  recipeId?: string;           // set for a recipe
  recipeDraftId?: string;      // set when n8n suggests a new recipe
  title?: string;              // free text without a recipe ("order pizza")
  servings?: number;
  date?: string;               // 'YYYY-MM-DD', optional
  status: MealPlanStatus;
  suggestedBy?: 'n8n';
  createdAt: Timestamp;
}

interface Invite {
  householdId: string;
  createdBy: string;           // uid
  expiresAt: Timestamp;        // a few hours for a code, a week for a link
  usedAt?: Timestamp;
  pair?: string;               // the code of a link and the other way around: using one uses up both
  householdName?: string;      // both only for links: what the invitation says
  inviterName?: string;
}

interface ListLink {           // all that is known before joining
  householdId: string;
  checklistId: string;
  listName: string;
  inviterName: string;
  guests: { id: string; name: string }[];  // those without an account, to come back on another device
}

interface Feedback {
  type: 'message' | 'crash' | 'import' | 'report';  // report: from the public page of a recipe
  text?: string;               // what the user wrote
  url?: string;                // the page, for a failed import or a report
  error?: string;              // for a crash or a failed import
  uid?: string;                // both only if the user allows a reply
  email?: string;
  app: string;                 // version and update status
  device?: string;
  createdAt: Timestamp;
}

interface SharedRecipe {       // a copy from when the recipe was shared
  name: string;
  description?: string;
  totalTime?: string;
  servings: number;
  ingredients: string[];       // lines as written
  steps: string[];             // empty for a recipe from another website
  source?: string;
  language: 'en' | 'de';       // of the units
}
```

Recipes and recipe drafts: see section 7.

Naming: in the UI, the entries of the catalog are called “items” and the lines of a recipe “ingredients”. Code and Firestore deliberately keep `ingredients`, `Ingredient` and `ingredientId`. In the same way, a “shop” is a `List` in `lists`, and what the UI calls a list is a `Checklist`.

Which household is active and which shop is currently selected is not stored in Firestore; each device remembers that locally.

### Security rules (basic idea)

```
function isMember(hid) {
  return request.auth != null
    && request.auth.uid in get(/databases/$(database)/documents/households/$(hid)).data.memberUids;
}

match /households/{hid}/{document=**} {
  allow read, write: if isMember(hid);
}
```

Joining by invitation: a non-member may only add their own `uid` to `memberUids` and must write the invitation code along with it. The rule uses `get()` on `invites/{code}` to check that `householdId` matches, `expiresAt` is in the future and the person who created the code is still a member.

Links contain a random token of about 122 bits, so having it is enough to read an invitation or a shared recipe without an account. A shared recipe can only be read as long as the recipe in the household names this link (`share.id`). Nobody can list them.

The link of a list works the same way: it can be read as long as the list names it (`share.link`). With it, a signed-in user (also an anonymous one) may enter themselves, and only themselves, in `share.guests` and `share.guestUids`. Those in `guestUids` can read this list and its entries, add entries, check off all of them and change or delete their own. The due date of others' entries only changes together with putting them back (see 6.9). Everything else in the household stays closed to them.

Only admins may remove others from `memberUids` or change `adminUids`. Only the last member leaving may set `deletedAt`.

## 6. Features

### 6.1 Household, people, invitation

- **Creating an account:** With Google, the first sign-in creates it. With email, the sign-in screen leads to a form for first name, email address and password (at least 8 characters). Firebase sends a link to confirm the address, in the app's language.
- **Confirming the address:** Until the link has been opened, the app only shows a screen that asks for it, where the email can be sent again. The app checks when it is opened again and on request. No household is created before that.
- Accounts created before December 23, 2026 do not have to confirm their address: they come from the Flutter app, which never asked for it. The app enforces the confirmation, not the security rules, because those cannot tell these accounts apart.
- On first sign-in, a household is created automatically, with a person for the user.
- **Inviting:** a member creates an invitation and sends its link, or shows its QR code. It is valid for a week and for one person. For someone nearby, there is also a short code to type in, valid for four hours. Using one uses up both.
  - The link says who invites to which household, before signing in. Opening it changes nothing; only “Join” does.
  - It survives everything in between: installing the app, creating an account and confirming the address. The sign-in screens show what is waiting. The welcome pop-up comes afterwards.
  - An invitation that is used, expired or withdrawn says so and names whom to ask for a new one.
- A household that was created automatically on first sign-in and is still empty is discarded when joining another one.
- A user can have several households, e.g. a separate one for a vacation with friends. The Household tab shows the open household. Tapping its name at the top lists all of them, to switch, create or join one. Leaving applies to the open household. Joining adds a household, the existing ones stay.
- The active household applies per device. With several households, its name is shown above the shopping list. Without a connection, you can only switch to a household that has been loaded on the device before.
- When the last member leaves a household, it is marked as deleted (`deletedAt`), and a Cloud Function deletes it with everything in it. This cannot be undone. Households of the Flutter app are not affected. You cannot leave your only household.
- People without an account (e.g. friends on vacation) can be added. If such a person joins later, `uid` is set on their existing person; all previous entries then automatically belong to them.
- **Managing people:** the Household tab lists everyone who belongs to the household: yourself first, then admins, members and guests. Tapping a person opens a sheet to rename or remove them. “Add someone” below the list offers both ways in: an invitation, or a guest without the app. Invitations the user created that are still open are listed with the people, so that they can be sent again or withdrawn (with “Undo”), also after a restart.
  - Whoever creates a household is its admin. Admins can remove members, appoint other admins and dismiss them; one admin always remains. Every member can invite others and add, rename and remove guests.
  - If no admin is left, or none was ever stored (households from before admins existed), the longest-standing member is admin. When the last admin leaves, the app names the successor beforehand.
  - Removed members lose access immediately and are told so in the app. If it was their only household, they get a new, empty one. To return, they need a new invitation.
  - The people themselves are kept in Firestore (guests with `removedAt`), so that their entries still show their name. Anyone who joins again gets their previous person back.
- Modules (e.g. recipes) are turned on and off per household in the Household tab (`activeModules`).
- **Settings:** What belongs to the device or the account rather than to a household is on its own screen, opened with the gear icon in the Household tab: language, notifications, signing out, feedback, the privacy policy, the import from the old app and deleting the account.
- **Deleting the account:** The settings offer it (required by Google Play). The user confirms with their password or Google account. Households without other members are deleted with everything in them. In shared ones, the user's person and access are removed, their entries stay, and links to recipes they shared stop working. They leave the lists that others shared with them, and their name is removed there. The same applies to data from the Flutter app. Requires a connection; if it is interrupted, the user can sign in again and repeat it.
- **Privacy policy:** `PRIVACY.md` is the only source, in English and German. The app shows the part in its language on its own screen, opened from the settings and from the screens for signing in and creating an account. Signing in does not ask to agree to it, it only informs. The screen needs no account, so https://fling-list.web.app/privacy is the public address for Google Play.
- **Language:** The UI is available in English and German, switchable in the settings. The device language is the default; the choice is stored per device. The ingredient parsers understand both languages, whichever one is selected.
- **Feedback:** The app offers it where something is missing or broken, and never asks for it on its own: no pop-ups, no ratings, no floating button.
  - A quiet line at the end of each tab (“An idea or a problem? Tell us”) and a row in the settings open a sheet with a text field. The line scrolls with the content and is hidden while selecting several entries. App version, update status and device are sent along, nothing from the household, and the sheet says so. No GitHub account is needed, and it can be sent offline. Text that was not sent is kept until the app is closed.
  - Feedback is anonymous. Only if the user allows a reply by email are their address and `uid` stored with it; deleting the account deletes this feedback too.
  - After an error while rendering, a screen offers to try again first. Those who are signed in can also say what led to the error; its message is sent along.
  - It is stored in Firestore under `feedback/{id}`, where the app can only create it. The maintainers get a push notification and read it in the Firebase console.
  - Those who prefer GitHub can open a prefilled issue in the public repository from the sheet, always in English. It has no label, because GitHub only accepts one from people who may set it.

### 6.2 Shopping list (MVP)

- There is **one shared shopping need** per household (`shoppingItems`). Shops are views of it (see “Shops”); you never choose a shop when adding something.
- Input is free text, e.g. “2 l milk”. A **shared parser** splits it into amount, unit and name. The same parser is used for the ingredient lines of recipes.
- The name is looked up in the item catalog via `nameNormalized` and `aliases` (see 6.5). If there is no match, a new item without a label is created without asking.
- While typing, up to five matching items of the household appear below the input, found by name or alias. Tapping one adds it right away with the amount typed so far (“2 l mi” → “Milk”, 2 l). Submitting the text still adds exactly what was typed.
  - If nothing matches, items with a similar name appear under “Did you mean” (“spinch” → “Spinach”), found like in the Items tab (see 6.5).
  - Suggestions say what is already on the list (“already on the list: 200 g”).
- After adding, a line below the input says what happened for a few seconds, because the entry is often further down: added, added as a new item, the new total, or that it was already there.

![A typing mistake, what was added, and undo after checking off](screenshots/shopping-list-feedback.png)

- **Notes** say what to look out for: “Avocado (but not the expensive one)”. What is in parentheses or after a comma becomes the note, and the item is still recognized. The suggestions show the note, so it is clear that it is kept.
  - The note is below the name on the list. A long one is cut off after three lines; the item sheet shows all of it. There, each entry has a field for its note.
  - A note belongs to the entry, not to the item: it applies to this purchase and is gone with the entry. If several entries of an item have notes, the list shows all of them.
  - Notes of recipe ingredients (“1 onion, finely diced”) are about cooking and do not go on the shopping list.

![A note while typing, on the shopping list, in the item sheet and on another list](screenshots/list-notes.png)

- Tapping an entry opens its item sheet (see 6.5). It also shows the sources of the entry.
- **One entry is stored per source. Entries are only combined for display:**
  - Grouped by `ingredientId`, with a total per dimension within each group.
  - Units that cannot be converted appear side by side: “Parsley – 200 g + 1 bunch”.
  - The item sheet shows the sources of a group (amount, origin, person). There, the amount of each entry can be changed, the entry deleted or moved to another item; the origin “Recipe” leads to the recipe.
- **New entries:** items that others have added since the last visit are marked “New” until the user leaves the list. Each device remembers the IDs of the entries it has shown. Entries hidden by the selected shop stay new.
- **Push notifications:** the other members are told when something is added (“Lia added Milk and Eggs”). Additions are collected per household and reported together after two minutes without another one, at the latest after ten minutes. Own additions and entries that are already checked off or removed again are left out. The app asks for permission once, as soon as a household has a second member, and does not show notifications while it is open.
- Checking off offers “Undo”. Taps in a row share one offer, which takes all of them back. The whole start of the row reacts, not only the circle.
- Checking off a group sets `checkedAt` on all open entries of the group. Checking off happens in the shared need and therefore in all shops.
- Checked entries appear under “Done”; a shop only shows those that belong to it. They disappear with “Clear done”. What gets cleared is what the current shop shows.
- If a recipe needs an item that is already checked off, a new, open entry is created.
- The shopping list provides functions for other modules, e.g. `addShoppingItems(items, source)`. One that removes the items of a meal plan entry comes with the meal plan. Other modules never write to `shoppingItems` directly.

- Selected entries can be sent as text (“2 l Milk (lactose-free)”, one per line), e.g. to someone without Fling.

#### Shops

- A shop is a named, ordered selection of labels (`lists/{listId}`), e.g. “Supermarket”, “dm”, “Hornbach”. Shops belong to the household. They are views of the shopping list, not lists of their own (for those, see 6.9).
- A shop shows the open entries whose item has at least one of its labels, in sections per label in the order of the shop.
- An item appears exactly once in a shop: under the first label of the shop that it has.
- An item with several labels appears in every shop that includes one of them: “Laundry detergent” with the labels “Toiletries” and “Household” is in every shop with “Toiletries” or “Household”.
- Items without a label appear at the end of every shop in the “No label” section. “Sort into labels” starts there (see 6.5).
- A shop does not show entries whose item has labels, but none of the selected shop's. A line at the end states how many there are (“3 more entries for other shops”); tapping it switches to “All”.
- “All” is built in, cannot be deleted (`lists/all`) and always contains every label. Its order can be set like that of any shop; labels missing from its stored order are appended at the end.
- You switch shops with a chip bar above the shopping list. Long-pressing a chip opens the shop for editing. On the shops page, shops are also created, sorted, renamed and deleted. A shop has a name, selection of labels and their order by drag and drop. A new label can be created right there; it is added to the shop immediately. If a shop is deleted, the entries remain in the shared need.
- If someone adds an item that the selected shop does not show, the app briefly points this out.
- Each device remembers locally which shop is currently selected.

#### Initial state

- A household starts with the labels “Fruit & vegetables”, “Bread & bakery”, “Chilled”, “Meat & fish”, “Frozen”, “Pasta, rice & canned food”, “Spices & baking”, “Sweets & snacks”, “Drinks”, “Toiletries”, “Household”, “Other” and a list “Supermarket” with these labels in this order. “Other” is a label like any other, for items that fit nowhere else, so that sorting comes to an end. The names are written in the language active at creation. All of this can be changed freely.
- The starter labels have fixed IDs so that two devices do not create anything twice. `labelsSeeded` on the household marks that the initial state is in place.
- Households whose items still have a single `category` field are migrated once on first start: each item's category becomes its first label. These categories are stored as German text: “Vorrat” (pantry) becomes the label “Pasta, rice & canned food”.

### 6.3 Recipes

- Recipes are created **by hand or by import**. The main path is typing on the phone; the import is the secondary path. Saved recipes can be edited.
- **Creating:** The plus in the Recipes tab immediately opens the empty form with the cursor in the name. As long as nothing has been typed, the header offers “Import recipes”; after that, “Save” takes its place.
- **Import, entirely in the app:** one field takes a link or a copied recipe, and a button next to it opens a file. Nobody has to choose a format; the app recognizes it.
  - Link: load the HTML and read the schema.org JSON-LD. Not available in the browser, which does not let a website read the pages of another one.
  - Text or file: RecipeMD, schema.org JSON or a saved recipe page. Archives: Nextcloud Cookbook (`.zip`), Paprika (`.paprikarecipes`) and Fling's own export.
  - All of them become a schema.org/Recipe. The ingredient lines are split with the shared parser and mapped to the catalog.
  - **One recipe** becomes a draft that is reviewed in the same form.
  - **Several recipes** share one review: a list to choose from, how many new items they add, and which files could not be read. Recipes the household already has (same name or same link) are listed separately and deselected. The chosen ones are saved directly, along with their new items; undo removes both.
  - Tags and headings such as “Dough” have no field yet. The review lists them as “Not imported”, so that nothing goes missing silently.
- Links and texts that other Android apps share with Fling open the import. A link to a shared recipe opens that recipe instead.
- **Export:** a single recipe with the share icon next to the pencil (“Share recipe”), several from the selection (“Export”). Selecting all of them is also the way to a backup.
  - One recipe: as a link (see 6.8), as text to send, as a RecipeMD file or as a schema.org JSON file. Several: one `.zip` with a `recipe.json` per folder, laid out like the folder of Nextcloud Cookbook, or one with RecipeMD files.
  - RecipeMD has no field for the total time and the source. They are written as lines of the description (“Time: 35 min”) and read back from there.
  - Amounts are exported as written, for the saved servings. Labels, pantry settings and links to items stay in the household.
- **One shared form** is used for creating, for reviewing a draft and for editing. Only a recipe that comes from outside starts as a draft; recipes created by hand are saved directly. When a draft is accepted, the recipe gets the ID of the draft.
  - One page, no forced steps. It looks like the recipe it creates: name, ingredients with the servings in their heading, preparation. Everything optional is in one block at the end.
  - The keyboard leads through it: Enter in the name jumps to the ingredients, Enter in an ingredient or a step creates the next one, Enter in an empty ingredient jumps to the preparation.
  - Optional fields: total time (in minutes; “1:15” is converted), source (link or free text such as “Cookbook, p. 84”), note. An imported image can be removed there.
  - Saving is done with a button in the header, which leaves the space above the keyboard to the form. If the name is missing, the form says so instead of disabling the button. Anyone leaving the form with unsaved changes is asked whether to save, discard or keep editing.
  - “Delete recipe” or “Discard draft” is at the end of the form. In the recipe view, a pencil in the header leads to editing, and a menu also offers deleting.
- **Ingredient lines** are free text, as on the shopping list (“200 g flour”). Amount and item are derived from them with the shared parser.
  - Each line is a text field and is changed directly. Enter inserts the new line below the current one, an emptied line disappears, a handle reorders. Pasted text becomes one line per paragraph.
  - Below the line being edited, small text shows what was recognized (“200 g · Flour”) and a button removes the line. Tapping the text opens the assignment to a different item.
  - The other lines only show what was recognized if it differs from what was written, e.g. “750 ml · Vegetable broth” below “750 ml vegetable stock”.
  - Nothing has to be assigned by hand: if there is no matching item, a new item without a label is created on saving. Below the ingredients, the form lists these items once.
  - If there is a similar item for a “new” line, it is shown next to it as a suggestion (“or Wheat flour?”). It is only assigned if the user taps it; nothing appears while typing.
  - If the user assigns a line to an existing item by hand, the name derived from the line is saved as an alias on that item. Later recipes then match automatically. Aliases can be seen and deleted in the item sheet (see 6.5).
  - An assignment made by hand stays as long as only the amount changes in the line. If the name changes, the item is derived from the text again.
- Preparation in the form: numbered lines that work like the ingredients, one per step.
- The Recipes tab has a search across recipe names and ingredients. Separate labels for recipes will only come with the meal plan.
- **Recipe view:** one page for deciding, shopping and cooking.
  - Tapping an ingredient ticks it off. The ticks are only for this visit and are not stored.
  - If a recipe has several steps, each one shows its ingredients with their amounts.
  - A recipe without steps offers to add them; there is no button for cooking mode then.
  - The item sheets of the ingredients (see 6.5) are in the menu under “Item settings”. A long press on an ingredient is the shortcut.
  - Large browser windows show ingredients and steps next to each other.
- Scaling servings: every recipe has base servings; scaling happens in the display and when adding to the shopping list.
  - Scaled amounts are rounded for display to what a kitchen can measure (“440 g”, “5¼ tbsp”). The recipe view says how many servings the recipe is for and leads back to them.
- **Adding to the shopping list**, directly from the recipes and without a meal plan:
  1. Choose one or more recipes.
  2. Review step: servings per recipe, a checkbox per item. Everything is preselected except pantry items; these are deselected but visible.
  3. If an item is already open on the shopping list, the line says so (“already on the list: 500 g”).
  4. Amounts: identical items of a recipe are added up, piece counts rounded up. Kitchen measures (tbsp, tsp, pinch) and tiny amounts (“2 cloves of garlic”) go on the list without an amount.
  5. One `ShoppingItem` with `source: { type: 'recipe', recipeId }` is created per item and recipe, using the shopping list's function (see 6.2).
- **Cooking mode:** one step per screen, large type, the display stays on, swipe to the next step. The ingredients of the step are at the top. If the recipe lacks this link, it is determined by matching names in the step text; if several ingredients match the same words, the closest one counts (“canned tomatoes”, not “tomato paste”).
- Image: link from the schema.org data. The user's own photos only later (requires an image picker, Storage and a new native build).
- If a page can be loaded but not imported, a tap sends its link as feedback (see 6.1), so that the import can be improved. Without a connection, this is not offered.

### 6.4 Meal plan

- A list of planned dishes, date optional. Free-text entries without a recipe are allowed and do not create shopping list entries.
- Status transitions:
  - `suggested` → `planned` (accept) or delete
  - `planned` → `transferred` (added to the shopping list)
  - `transferred` → `cooked`
- **Adding to the shopping list:**
  1. Collect all entries with status `planned` and a recipe.
  2. Scale ingredient amounts by `servings / recipe.servings`.
  3. Review step as in 6.3: a checkbox per item, pantry items are deselected but visible. The rules for amounts and the note about open entries apply as described there.
  4. Create one `ShoppingItem` with `source.type = 'mealPlan'` per item and plan entry.
  5. Set the plan entries to `transferred`.
- If a plan entry is removed, its shopping list entries are deleted. Entries from other sources are not affected.
- Writing and deleting go through the shopping list's functions (see 6.2).

### 6.5 Items and labels

- There is **one catalog for everything you can buy** (groceries, toiletries, hardware store …). Its entries are called “items”. The ingredients of a recipe are linked to items.
- An item has any number of labels. Labels belong to the household and can be created, renamed and deleted freely.
  - Renaming takes effect everywhere.
  - Deleting removes the label from all items and all shops after a confirmation.
  - Duplicate labels can be merged: items and shops get the remaining label instead.
  - Labels have no hidden behavior.
- **Pantry** is a separate switch on the item (`pantryStaple`), not a label. Meaning: in the review step before the shopping list, the item is deselected but visible (see 6.3).
- The app guesses neither labels nor pantry status. New items start without a label; there is no mandatory dialog when creating them.
- **Everything can be edited and deleted**, or leads to the page where that is possible. This applies to items, labels, shops, lists and their entries, and recipes.
- **Selecting several:** in the shopping list, the other lists, items, recipes, labels and shops, a long press or “Select” starts a selection. The header shows the number and “Select all” (only what the current search and filter show); the actions are at the bottom. The back button ends the selection.
- **Undo instead of asking:** what can be brought back is done right away and offers “Undo” for a few seconds. The app asks first when an action affects other things (items in use, labels) or cannot be undone (merging). Undo only restores what the action changed.
- **Names are unique:** renaming an item or label to a name that is already taken offers to merge the two.
- **Fields without a save button** (names of items, labels, shops, people and the household, amount, text or note of an entry) apply the text as soon as the field loses the cursor, the keyboard closes or the screen is left.
- **Dialogs** all work the same (see [the audit](dialogs.md) for the reasons):
  - The X, a tap outside and Android's back button (Escape in the browser) always close a sheet, and all mean the same. Only while something is being saved, none of them works.
  - A further step in a sheet has a back arrow. The back button leads one step back, the X and a tap outside close the sheet.
  - A sheet either applies changes immediately or has a button that saves, never both. No button only closes the sheet: there is no “Done” or “Cancel”.
  - The one exception is the end of sorting items into labels: it only says what was done, so it has a “Done” button, and the back button closes it. The arrow still takes back the last answer.
  - Choosing one thing closes the sheet. Switches and choosing several do not.
  - If closing would lose more than one short field, the app asks first (editing several items, importing recipes). Feedback keeps its text instead.
  - The title names the thing or the task. Destructive actions are the last row, set apart.
  - Questions and messages can always be dismissed. For a question, that means “Cancel”.
- **Item sheet:** everything about an item in one place. Changes apply immediately, without saving. The same sheet is opened from the shopping list, the Items tab and a recipe.
  - It first shows the item: its entries if it is on the shopping list, labels, aliases, the pantry switch, and the recipes that use it, as links. The button at the bottom is the most likely next action: check off, or add to the list.
  - Labels and aliases are changed in a step of their own. Several labels can be selected, a new label can be created right there, and a link leads to label management. For an item without a label, the labels are on the first page.
  - Rename, merge, assign to a different item, remove from the list and delete are in the menu “⋮”.
  - Merge: the opened item stays, the chosen ones become aliases of it. Items with similar names are suggested, including typing mistakes.
  - Delete: its entries on the shopping list are removed as well. Recipes keep their ingredient lines; for a line whose item is missing, the name from the line counts. If there is an item with this name (again), that one applies; otherwise it is created anew as soon as the recipe is added to the shopping list.
- **Sort into labels:** a run-through of all items without a label, one after another. One tap on a label assigns it and leads to the next item. An item can also get several labels or be left for “Later”, which decides nothing; going back takes the last answer back. The progress bar only counts answers. At the end, it says how many items were sorted and how many are left.
- **Items tab:** the catalog, with filter by label and label management. There, a label's item count leads to the catalog filtered by it.
  - “All” shows the items in sections per label, in the order of the list “All”. As in a shop, an item appears once, under its first label; items without a label come last. A line at the top says how many there are and starts sorting them.
  - “+” puts an item on the shopping list, without an amount and with “Undo”. Items that are already on it have a check mark and their amount instead.
  - The search covers all items, whatever the filter. If an alias matches, the item says which one. If nothing matches, items with a similar name come first (“Avocdo” → “Avocado”), then the option to create a new one. Enter opens the item if it is clear which one is meant, and creates one if there is nothing similar.
  - Large browser windows show the opened item next to the list.

### 6.6 Welcome and import from the old app

- On first start, a pop-up introduces the new app: shared shopping list, recipes, shared household. Those who are alone in their household can enter an invitation code from there. It appears once per device and account; without a connection, it waits for the next start, and after opening a link until that is done.
- If the account has data from the Flutter app (0.11.x), the pop-up offers to import it into the current household. Anyone with several old households chooses among them. Anyone who declines can still find the import in the settings.

| Old | New |
|---|---|
| List | Label and shop with this name |
| Open entry | Item with this label, plus an entry on the shopping list |
| Completed entry | only the item |
| Tag | additional label |
| Template | Recipe without preparation, with the base servings of an empty form |

- Existing labels, shops and items are recognized by name and reused.
- Tags named like a template do not become labels: the old app assigned them itself when applying the template.
- **The old data is not deleted.** The old household records in `importedInto` which new households it was imported into, and is no longer offered there. Everything will be deleted at once when the old app is shut down.
- The import goes into the active household. With several households, the pop-up names it.
- If the old household has already been imported into a different new one, it is not preselected. If the user is a member there, the app names that household; otherwise it advises asking for an invitation to it.
- An interrupted import can be repeated without creating anything twice.
- The data is only found if the sign-in leads to the same Firebase account. This is always the case with the email and password from the old app. With Google, Firebase only links Gmail addresses on its own.

### 6.7 Assistants

Assistants on the phone, such as Gemini, can use the app through Android AppFunctions (Android 16 and later). This also works while the app is closed.

| Function | Effect |
|---|---|
| `addShoppingItems` | Adds items, parsed like the input field of the shopping list |
| `getShoppingList` | Reads the open items with their notes |
| `checkOffShoppingItems` | Checks off open items |
| `searchRecipes`, `getRecipe` | Finds and reads recipes |
| `addRecipeToShoppingList` | Adds the ingredients of a recipe, optionally for a number of servings |

- The functions work on the household that is active on the device, as the signed-in person. A function of a module that is turned off reports an error.
- Nothing can be deleted, and everything that is added or checked off can be undone in the app. That is why these entries are saved directly instead of starting as a draft (see section 4, rule 5).
- Adding a recipe has no review step; its defaults apply, so pantry items are left out. The answer names them.
- Offline, the functions use the cache, and changes sync later.
- Which assistants may call the functions is decided by Android, not by the app.

### 6.8 Sharing by link

Fling spreads when someone gets something useful from it. That is why everything that is shared works for the recipient first, without an account, and only then leads to the app. This also applies to lists (see 6.9).

**Sharing a recipe**

- “Send a link” comes first in “Share recipe”. It creates a public page with a copy of the recipe. Changes only appear there when the link is sent again.
- As long as a recipe has a link, the sheet also offers to view the page and to stop sharing. The page then disappears within five minutes, because it is cached that long. The same applies when the recipe, the household or the account of whoever shared it is deleted. Copies that others saved stay.
- The page contains name, note, time, servings, ingredients, preparation and source, but nothing about the household or who shared it.
- **A recipe from another website** belongs to its author. Its page shows the ingredients and leads there for the preparation, without note or steps. Images are never shown, because they are never the user's own.

**The page** (`/r/{id}`)

- It is good to cook from: servings can be changed, ingredients ticked off and copied, and the screen stays on.
- Buttons are in the language of the reader, the recipe is as written. Messengers show a preview with time, servings and number of ingredients.
- One main button: “Save in Fling”. On Android, it offers Google Play or the browser; elsewhere, it leads to the web app without mentioning Google Play. There are no banners and no pop-ups.
- It sets no cookies, loads nothing from other servers and does not appear in search engines. At the end, it can be reported; the maintainers are notified as about feedback.
- In the app, the link opens the recipe to read. “Save recipe” saves it right away, with undo. If the household already has it, that one opens.

**Links and the app**

- The Android app opens `/r/`, `/join/`, `/l/` and `/lists/` directly, everything else on this address stays in the browser. The page itself is also at `/view/{id}`, which the app does not open.
- If the app has to be installed first, Google Play hands the link over to it.
- `/about` explains Fling to those who come across it. It is the only page for search engines.

**Counting:** Cloud Functions count per month how many recipe links were created, recipes saved from a link and invitations used (`stats/{YYYY-MM}`). Only numbers, nothing about people or recipes. Google Play shows which of the pages installations come from.

### 6.9 Other lists

To-dos, packing lists, movies to watch: lists with their own entries that have nothing to do with shopping.

![The shopping list, all lists in one sheet, and a list of to-dos](screenshots/lists.png)

- **Switching:** tapping the title of the shopping list opens a sheet with all lists and how many entries are open in each, like switching households. The shopping list comes first, then the others in the order they were created, then “New list”.
- **There are no types of lists.** Creating one only asks for its name. Shops (see 6.2) are created in the chip bar, so nobody has to tell the two apart in a form. A list was not made a chip next to the shops, because those filter one list, and “All” would not contain it.
- The app always starts with the shopping list, so that nobody stands in the shop in front of their to-dos. A tapped notification leads there too. Until the app is closed, the open list stays open.
- **Entries are only text**, on one line. “2 l milk (fresh)” stays as typed: no amounts, no items, no labels, no notes. A new entry appears at the top, right below the input.
- Tapping an entry opens it: change the text, add a note, set a due date, check it off, delete it, see who added it.
- Checking off, “Done” with “Clear done”, the mark “New”, selecting several, sending as text, undo and offline use work as on the shopping list.
- “Put all back” brings all done entries back at once, e.g. to use a packing list again. Their due dates are removed, otherwise the list would be overdue right away. Undo brings the dates back.
- Rename and delete are in the menu “⋮”. Deleting a list deletes its entries, with undo.
- **Moving entries:** see below.
- Everyone in the household sees all lists. A single list can also be shared with others, see below. Additions are not reported by push notification: a packing list that grows over an evening would alert the others again and again.
- The lists are part of the Lists tab and cannot be turned off (no entry in `activeModules`). Assistants (see 6.7) do not know them.

#### Due dates and reminders

![Setting a due date, a list with due dates, an open entry, and the way there from the shopping list](screenshots/due-dates.png)

- **An entry can have a due date.** It is optional, and a list on which nobody uses it looks as before. So there are still no types of lists.
- **It is a day without a time.** A household plans in days, and the reminder comes in the morning anyway.
- **Setting it:** while typing a new entry, a calendar icon appears in the input. An existing entry has a row for it. Both open the same page with “Today”, “Tomorrow” and a calendar; one tap sets the day. Past days cannot be chosen. Dates in the text (“by Friday”) are not recognized, entries stay as typed.
- **Showing it:** a line below the text and the note says “Today”, “Tomorrow” or the date. Overdue ones are red.
- **Order:** open entries with a due date come first, the earliest at the top. Below, the others are as before, with the latest first.
- **On the way there:** the app starts with the shopping list, where nobody would see that something else is due. A line below its title therefore says how many entries on the other lists of the household are due or overdue (“2 due on other lists”), and so does each list in the sheet. Without the Android app, this is the only reminder.
- **Reminder:** on the day itself at 8 in the morning, everyone who uses the list gets a push notification (“To do: Due today: Return the parcel and Call the landlord”).
  - *Everyone*, because entries are not assigned to anybody. This includes guests with an account, who use the app like members.
  - *One per list*, so that a tap opens the right list. Its title is the name of the list and not of the household, which guests must not see.
  - *Only once.* What is overdue stays visible in the app, but does not alert anyone every morning. What is set to today after 8 has no reminder.
  - Entries that are done by then are left out.
  - 8 o'clock applies in the time zone of each device. The app stores it with the registration of the device. Devices without one run a version that does not know due dates, and get nothing.
  - Reminders have their own notification channel, so that they can be turned off or made louder in Android without the ones about the shopping list. They also appear while the app is open.
  - The app asks for the permission when someone sets a due date for the first time, also in a household with only one member. If notifications are turned off, the page for the due date says so.
- **Why a Cloud Function sends them** instead of each device scheduling its own: a device only learns about a date that others have set, or an entry they have checked off, while the app is running.
- **Not on the shopping list.** It answers “what do I get in this aisle?”, not “what is next?”, and sorting by date would destroy the walking order. “By Friday” is also ambiguous there: baguette is needed *on* Friday, candles any day before. And several entries are one row, which could have several dates. For the rare case, a to-do “Get baguette” does it. The meal plan (see 6.4) brings dates of its own.
- The widget shows due entries first, with their date. It writes out the day instead of “Today”, because it may be drawn hours before it is looked at.

#### Moving entries to another list

Some of what is on the shopping list is for the party list that friends can see, and after the party, the rest goes back.

![Selecting items, choosing the list, moved with undo, and the shared list](screenshots/moving-entries.png)

- **“Move”** is one of the actions for selected entries, on the shopping list and all other lists. For a single entry, it is also in its sheet. It opens the other lists of the household and “New list”. Tapping one moves the entries, says so and offers “Undo”. The current list stays open.
- **Moving is the default**, because what is on two lists is easily bought twice. “Keep on …” in the same sheet copies instead. It is off again the next time.
- A shared list says with whom it is shared, as when switching lists. There is no further question.
- **An entry arrives as if it had been typed there:** at the top (with a due date, where that belongs), added by whoever moved it, and “New” for the others. Only what is done stays done, otherwise “Select all” would bring back what has been bought.
  - Between two of the other lists, the due date comes along. The shopping list has none, so it is lost there, and undo brings it back.
  - From the shopping list, each row becomes a line of text, “200 g Salted nuts”, with its note. Labels, shops and the recipe it came from stay behind.
  - To the shopping list, the line goes through the parser. Unknown items are created without a label, and undo removes them again. What is in parentheses or after a comma becomes part of the note, as when typing. The household is notified as usual.
- Entries that are already on the other list are not merged there: lists only know text. The shopping list adds up amounts anyway.
- Guests cannot move entries, and lists of other households are not offered.
- Drag and drop was left out because two lists are never visible at once, and entries that are on two lists at the same time because it would no longer be clear what checking one off means.

#### Sharing a list

A party, a trip, a present: some lists are for people who have no business in the household. A link lets them use this one list, without an account and without the app.

![Sharing a list, joining with a name, and the list as a guest sees it](screenshots/list-sharing.png)

- **Sharing:** “Share list” in the menu “⋮” sends a link. Everyone who has it can join until it is turned off, so one link in a group chat is enough. It leads to the web app, where a name is all it takes. Those with an account are recognized and find the list under “Shared with you” in the sheet with all lists.
- **Guests** add entries, check off all of them and put them back, and change or delete their own, including the due date. Renaming, “Clear done”, deleting the list and everything about sharing is up to the household. Every member can do that, not only the one who shared it.
- **Who is who:** on a shared list, a name at the end of each row says who added the entry or, once it is done, who checked it off. Nothing is shown for one's own. The line below the title says with whom the list is shared and opens the people.
- **Guests see** the list and the names of everyone who uses it, which includes the members of the household. They see nothing else of the household, not even its name.
- **Ending it:** turning off the link keeps those who are in. Turning it on creates a new one. Removing someone also turns off the link, otherwise they could come right back. “Stop sharing” does both for everyone. Removing and stopping can be undone. The entries and their names stay.
- **Leaving:** guests can leave a list, but only come back with a link.
- **Without an account**, a guest only has the list in this browser. There are no tabs, only a line at the bottom that offers an account. Creating one or signing in to an existing one takes the lists and entries along, even if the link has been turned off since. On another device, the page of the link asks “Are you on this list already?” and offers the names. Whoever has the link is trusted with this: they could pass themselves off as another guest without an account, but not as someone who has one.
- The shopping list cannot be shared this way. It consists of the items, labels and shops of the household, and for shopping together there are households.

![Before sharing, a list next to one's own, a guest's list in German and dark mode, and an address without access](screenshots/list-sharing-more.png)

#### Addresses

- Each list has its own address, `/lists/{id}`. In the browser, reloading stays on the list, and the title of the tab says which one it is. `/` is the shopping list.
- The address opens the list for those who can use it anyway, also if it is in another one of their households. For everyone else, it only says that they cannot open the list, not whether it exists. Joining takes the link, `/l/{token}`.

### 6.10 Widget

A widget for the Android home screen shows one list: the shopping list or another list of the household. The most frequent
things work without opening the app.

- **Checking off:** tapping the circle checks an entry off. It stays where it is for five seconds, crossed out, and a second
  tap takes that back. Each tap starts the time again, so nothing moves under the finger while checking off several entries.
  Only then is the change stored, and the entries disappear. A widget cannot show the undo bar of the app,
  and an entry that is gone after a wrong tap would have to be found again in the app.
- **Adding:** “+” opens a small input above the keyboard, without starting the app. It understands the same as the input of
  the list, says what was added and stays open for the next entry. Suggestions are only in the app.
- **Switching lists:** tapping the title offers all lists of the household. Each widget remembers its own list, so there can
  be several. A new widget shows the shopping list without asking.
- Tapping an entry opens the list in the app.
- Notes are in parentheses after the entry.
- The shopping list is in the walking order of “All”, with totals. Shops cannot be selected.
- The widget belongs to the household that is active on the device. If its list is not there, it shows the shopping list. With
  several households, the input names the one it adds to.
- It works offline. Changes made on this device appear right away, those of others about every 30 minutes, when the app is
  opened and when switching lists. Android may delay this while the phone is not used.
- Colors come from the wallpaper (Android 12 and later) or from Fling, in light and dark mode.
- After signing out, it shows nothing of the household and leads to the app.
- Lists that others share by link are not offered, and guests without an account cannot use it.

![Entries that were just checked off, adding from the home screen, switching lists, and dark mode](screenshots/widget.png)

### 6.11 Savings

Which money in the household's accounts is meant for what: progress of goals, who saves how much of them, what is still free, and planned payments. All
of it, including the data model, is described in [savings.md](savings.md). It is off by default, because all members see all
amounts.

## 7. Recipe format

### Contract

**Every source provides a schema.org/Recipe as JSON-LD.** The import, n8n photo parsing and all later sources use the same format. Connecting a new source always means: generate a schema.org/Recipe and store it as a draft (several from one file: see 6.3). Recipes created by hand are saved in the same format, but without a draft.

### Stored fields

From schema.org (excerpt):

- `name`
- `description` (the “Note” in the form; on import, the page's description text)
- `image` (URL)
- `recipeYield`
- `totalTime` (total time as an ISO 8601 duration, e.g. `PT1H15M`; the import falls back to `prepTime` plus `cookTime`)
- `recipeIngredient: string[]` (ingredient lines as they appear in the recipe; identical to `ext.ingredients[].raw`)
- `recipeInstructions: HowToStep[]`
- `isBasedOn` (source: the address of the recipe page or free text)

Extension under a separate key, e.g. `ext`:

```ts
interface RecipeExtension {
  servings: number;                    // base servings, normalized from recipeYield
  ingredients: Array<{
    raw: string;                       // line as it appears in the recipe; identical to recipeIngredient
    ingredientId: string | null;       // null only in a draft: no matching item found
    suggestedName?: string;            // name for the new item, derived from the line
    amount?: number;                   // per base servings, in the base unit
    unit?: Unit;
    stepIndices?: number[];            // optional: which steps need it
  }>;
}
```

If the user edits an ingredient line, `recipeIngredient` and `raw` change together.

A saved recipe can also have `share: { id, sharedAt, sharedBy }`, its public link, and `fromLink: true` if it was saved from one (see 6.8). Neither is exported.

### Drafts

```ts
interface RecipeDraft {
  recipe: SchemaOrgRecipe & { ext: RecipeExtension };
  source:
    | { type: 'url'; url: string }
    | { type: 'file'; name?: string }   // chosen file or pasted text
    | { type: 'n8n'; input: 'image' | 'text' | 'url' | 'search' };
  leftOut?: { tags: string[]; headings: string[] };  // in the source, but without a field in Fling
  status: 'pending' | 'accepted' | 'discarded';
  createdAt: Timestamp;
}
```

On acceptance, every `ingredientId: null` is resolved automatically: if an existing item matches by name or alias, it is linked; otherwise a new item without a label is created. The user can correct the assignment in the form (see 6.3). Then a `Recipe` is saved under the ID of the draft.

### Schema as code

- Defined once in Zod (e.g. a `schema/` package in the repo).
- JSON Schema generated from it for n8n and as a structured output schema for LLMs.
- The documentation of the format is this schema plus this section.

## 8. n8n integration (after the MVP)

### Pattern

1. The app (or another source) calls an n8n webhook and does not wait for the result.
2. n8n processes the request and writes directly to Firestore using a service account.
3. The app shows the result via a realtime listener.

### Security

- The service account bypasses the security rules. Therefore every household has a secret token in `households/{id}/private/integration`.
- The app sends `householdId` and the token along; n8n reads the document and compares before it writes.
- n8n only ever writes to the household of the verified token.

### Planned workflows

**Parse recipe**
- Input: photo, text or URL
- Output: `recipeDrafts` with a complete schema.org/Recipe including `ext` (ideally with `stepIndices`)

**Suggest meal plan**
- Input: number of dishes and a free-form requirement, e.g. `{ count: 4, constraints: "high in fiber" }`
- Output: `mealPlanEntries` with status `suggested`
- Sources, in this order of priority:
  1. The household's own recipe collection. Variety based on the entries most recently marked as `cooked`.
  2. Only if the collection is not enough: web search for real recipe pages, import via schema.org, stored as a `recipeDraft`. The plan entry then refers to it via `recipeDraftId`.

## 9. Module convention

A module consists of:

- a folder in the code (screens, logic)
- one or more collections under `households/{id}/`
- optionally its own n8n workflows following the pattern in section 8
- an entry in `household.activeModules`

The core only comprises sign-in, household, people, the item catalog with labels, and navigation. The catalog is used by all modules that deal with things you can buy.

### Navigation

Four tabs, and a fifth one with “Savings”. A phone has no room for more, so the meal plan will need a place inside “Recipes”:

| Tab | Content |
|---|---|
| Lists | Shopping list with the chip bar of shops, which are edited from there (see 6.2); the other lists (see 6.9) |
| Recipes | Recipe collection with search, form, cooking mode and adding to the shopping list (see 6.3) |
| Savings | Only if it is turned on: goals, accounts and what is free (see 6.11) |
| Items | Catalog and label management (see 6.5) |
| Household | Create, switch and leave households, people, invitation, turn modules on and off, language (see 6.1) |

### Foreseeable modules (not in the MVP)

| Module | Sketch | Interaction |
|---|---|---|
| Notes | Its own collection | Optional reference to a recipe or similar |
| Finances/debts | Each expense is an entry (who paid, split across `personId`s); balances are only computed | “Record expense?” after a completed shopping trip; relevant for vacation households with friends |
| Watering plants | Recurring tasks, local notifications on the device | The “recurring task” building block is only extracted once a second module (e.g. a cleaning schedule) needs it |

## 10. Technical notes

- **Do not `await` Firestore writes in the UI.** The promise only resolves after confirmation by the server and hangs offline. The local cache and listeners show the change immediately.
- Offline persistence is enabled by default in `react-native-firebase`. The cache is only filled after the first online load.
- Transactions do not work offline and should not be used in offline paths (shopping list).
- Google Sign-In via `@react-native-google-signin/google-signin` with Firebase Auth. Email and password (including the emails for confirming the address and resetting the password) directly via Firebase Auth. Firebase does not report when an address is confirmed, so the app has to reload the user.
- If the app is to be released for iOS in the App Store, “Sign in with Apple” is also required.
- When switching to the Blaze plan, immediately set a budget limit with an alert.

## 11. Roadmap

Each step is only done when its success criterion is met in everyday life.

1. **Shopping list with sign-in and invitation code**
   - Scope: household, people, item catalog with Items tab, parser, labels, shops, offline
   - Success: Lia uses the app instead of the previous list solution.
2. **Recipes**
   - Scope: URL import and creation by hand through a shared form, editing, search, servings, cooking mode, adding to the shopping list with a review step
   - Success: You cook at least one recipe from the app.
3. **Meal plan**
   - Scope: plan entries, adding to the shopping list with the same review step, labels for recipes
   - Success: A complete week runs through the app.
4. **n8n workflows**
   - Scope: photo and text parsing, automatic meal plan
   - Success: A plan from “4 dishes, high in fiber” is accepted and cooked.
5. **More modules**
   - Scope: savings (done, see 6.11), finances, notes, plants
   - Success: to be defined for each as needed

## 12. Open questions

None of them blocks step 1.

- Which LLM n8n uses for parsing and plan suggestions.
- Whether working offline for several days (e.g. a vacation without a connection) must be supported, beyond the supermarket scenario.
- Whether lunch or meal prep will be planned in addition to dinner.
