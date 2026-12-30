<div align="center">

<img src="public/icon-192.png" alt="" width="96">

# Pudding

**The shared shopping list and recipe book for your household.**

[![CI](https://github.com/garritfra/pudding/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/garritfra/pudding/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/garritfra/pudding)](https://github.com/garritfra/pudding/releases)
[![License: MIT](https://img.shields.io/github/license/garritfra/pudding)](LICENSE)

**[Get it on Google Play](https://play.google.com/store/apps/details?id=de.garritfra.fling)** ·
**[Open it in your browser](https://fling-list.web.app)**

</div>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/shopping-list-dark.png"><img src="docs/screenshots/shopping-list-light.png" alt="Shopping list, sorted by the sections of the supermarket" width="24%"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/recipe-dark.png"><img src="docs/screenshots/recipe-light.png" alt="Recipe for red lentil curry, scaled to four servings" width="24%"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/add-to-list-dark.png"><img src="docs/screenshots/add-to-list-light.png" alt="Choosing which ingredients go on the shopping list" width="24%"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/cooking-mode-dark.png"><img src="docs/screenshots/cooking-mode-light.png" alt="Cooking mode showing one step with its ingredients" width="24%"></picture>
</p>

Everyone in your household adds to the same list. Pudding sorts it the way you walk through the shop, adds up what
several recipes need, and keeps working when the supermarket has no reception.

Pudding was called Fling up to version 1.5.0.

## Features

**Shopping list**

- Type what is missing, e.g. “2 l milk”. Pudding recognizes the amount and the item, and suggests items your household already uses.
- Add a note for whoever goes shopping, e.g. “Avocado (but not the expensive one)”.
- One shared list, with a view per shop: “Supermarket” and “DIY store” only show what you get there, in your walking order.
- Works offline and syncs as soon as you are connected again.
- See what others have added since you last looked, and get a notification about it.

**Other lists**

- Keep to-dos, packing lists and anything else next to the shopping list, shared with your household.
- Check things off together, and put everything back on the list to use it again.
- Give an entry a due date. Everyone who uses the list is reminded that morning, in the Android app.
- Move entries between lists, e.g. from the shopping list to one you share with friends.
- Put a list on your Android home screen as a widget, to check things off and add new ones right there.
- Share a single list with anyone by link, e.g. for a party. They only need a name, no account and no app.

**Recipes**

- Write your own, or import them from a link, a copied text or a file, e.g. from Paprika or Nextcloud Cookbook.
- Share a recipe with a link that anyone can open, even without Pudding, or export your collection for other apps and as a backup.
- Scale the servings and put the ingredients on the shopping list. What you always have at home is left out.
- Cooking mode shows one step at a time in large type and keeps the screen on.

**Household**

- Invite others with a link or QR code, or add people who don’t use the app.
- Keep several households, e.g. one for a trip with friends.

Pudding is available in English and German, with a light and a dark theme.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/web-dark.png"><img src="docs/screenshots/web-light.png" alt="Pudding in a desktop browser"></picture>

## Get Pudding

- **Android:** [Google Play](https://play.google.com/store/apps/details?id=de.garritfra.fling)
- **iPhone, computer and everything else:** [fling-list.web.app](https://fling-list.web.app), in the browser. It needs a
  connection to load. Notifications and importing recipes from a link are only available in the Android app.

Sign in with Google or an email address. Your household is created automatically, and you can invite others from the
Household tab.

Something is missing or broken? [Open an issue](https://github.com/garritfra/pudding/issues), or use “Give feedback” in the
app’s settings. [`CHANGELOG.md`](CHANGELOG.md) lists what is new. A meal plan is next on the roadmap.

## Privacy

Pudding has no ads and no usage analytics. The [privacy policy](PRIVACY.md) says what is stored and who can see it. It is
also in the app's settings and at [fling-list.web.app/privacy](https://fling-list.web.app/privacy).

## Development

Pudding is built with [Expo](https://expo.dev) (React Native, TypeScript) and Firebase. To try it out on your computer, you
need Node 22 and Java 25, but no Firebase account and no Android device:

```bash
git clone https://github.com/garritfra/pudding.git
cd pudding
npm install
npm --prefix functions ci
npm run emulators                              # local Firebase, keep it running

# In a second terminal
EXPO_PUBLIC_USE_EMULATOR=true npm run web      # http://localhost:8081
```

Create an account with any email address. No email is sent: the link that confirms the address appears in the output of
the emulators.

Before opening a pull request, run `npm run typecheck && npm run lint && npm test`.

More documentation:

- [Development](docs/development.md): project structure, Android builds, translations, Firebase projects, previews
- [Specification](docs/specification.md): what Pudding does and why, data model, roadmap
- [Releasing](docs/releasing.md): test APK, Google Play, Cloud Functions
- [Deployment](docs/deployment.md): Firebase stages and their setup

## License

[MIT](LICENSE)
