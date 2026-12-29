# Pudding brand kit

![Logo, mark, app icon, colors and lettering of Pudding](overview.png)

## Idea

A pudding that is also a house: caramel for the roof, custard for the walls, and a face, because someone is home. Pudding
is where a household keeps everything it shares. Shopping and recipes are the start, so neither is part of the name or the
logo.

- **Name:** Pudding. Always with a capital P, never “the Pudding app” or “PUDDING”. The same in every language.
- **Tagline:** “For everything at home”, in German “Damit zuhause alles läuft”.
- **Character:** warm, calm and a little silly. The logo is the cute part. The app around it stays plain and quick to use.

## Files

| Folder | Content |
| --- | --- |
| [`logo/`](logo) | Logo, mark and lettering as SVG, and as PNG with a transparent background in `logo/png/` |
| [`font/`](font) | Fredoka Medium and SemiBold (SIL Open Font License) |
| [`store/`](store) | Icon for Google Play, and what its screenshots and feature graphics are made from, see [Google Play](#google-play) |
| [`social/`](social) | Preview image for GitHub and links (1280 × 640), and a profile picture |

The app icons are in [`assets/icon-src/`](../assets/icon-src), see [`docs/releasing.md`](../docs/releasing.md).

## Logo

| File | Use |
| --- | --- |
| `logo-light`, `logo-stacked-light` | On cream, white and other light backgrounds |
| `logo-dark`, `logo-stacked-dark` | On dark backgrounds, with the plate |
| `logo-ink`, `logo-white` and stacked | When only one color is possible, or on photos and other colors |
| `mark` | Alone, where the name is already nearby, on a colored or dark background |
| `mark-no-plate` | The same, on light backgrounds where the white plate gets lost |
| `mark-no-face` | Decoration next to a mark with a face, so that there is only one face |
| `mark-one-color-ink`, `mark-one-color-white` | One color, from 32 px |
| `mark-small` | One color below 32 px, e.g. in the status bar |
| `wordmark-*` | The name alone |
| `drip` | Caramel edge for the top of a graphic. It repeats every 480 units |

- **Space:** leave at least the width of the chimney free on all sides, better twice that.
- **Smallest size:** the logo 24 px high, the mark in color 32 px. Below that, use `mark-small`.
- **Don’t** change the colors, stretch, tilt or outline the logo, add shadows, give it another face, or set the name in
  another font.

## Colors

| Name | Hex | RGB | Use |
| --- | --- | --- | --- |
| Caramel | `#9A4E15` | 154 78 21 | Roof, name, buttons and links on light backgrounds |
| Custard | `#FFD66B` | 255 214 107 | Walls, buttons and links on dark backgrounds |
| Cream | `#FFF8E8` | 255 248 232 | Background |
| Raspberry milk | `#F8BFC0` | 248 191 192 | App icon and store graphics, not in the app |
| Burnt sugar | `#2E2118` | 46 33 24 | Text |

Only in the logo: custard shade `#F3B93F`, roof highlight `#B96A2A`, eyes and mouth `#4A2508`, cheeks `#F58F8F`, plate
`#FFFFFF`.

In the app:

| Token | Light | Dark |
| --- | --- | --- |
| `background` | `#FFF8E8` | `#1A120D` |
| `surface` | `#FFFFFF` | `#2E231B` |
| `sheet` | `#FFF8E8` | `#241A13` |
| `text` | `#2E2118` | `#F8EFE2` |
| `muted` | `#75675A` | `#B8A796` |
| `border` | `#EFE2C8` | `#47392D` |
| `primary` | `#9A4E15` | `#FFD66B` |
| `primaryText` | `#FFF8E8` | `#3A2008` |
| `danger` | `#C0272D` | `#FF8F85` |
| `onInverse` | `#FFD66B` | `#9A4E15` |

[`src/ui/theme.ts`](../src/ui/theme.ts) is the source of these. The public pages repeat them in
[`functions/src/pages/style.ts`](../functions/src/pages/style.ts), and the Android widget in the `colors.xml` of
[`modules/fling-widget/`](../modules/fling-widget), for Android before version 12. Text has a contrast of at least 4.5 : 1. Never write in
custard on a light background or in caramel on a dark one.

## Type and shape

- **Fredoka SemiBold** for headlines in graphics, **Fredoka Medium** for the line below. Short lines only.
- **The system font** for everything in the app and on the public pages. It is easier to read in a list, and it needs no
  download.
- Corners are round: 16 for cards, buttons, fields and sheets, 8 for small things inside them.
- One mark with a face per picture. The app shows it when signing in, not next to the shopping list.

## Voice

Pudding speaks like someone you live with: friendly, short and to the point. German uses “du”, and “ihr” for the household.

| | Yes | No |
| --- | --- | --- |
| Say what it does | “Add to list” / „Auf die Liste“ | “Submit” / „Absenden“ |
| Say what went wrong and what helps | “Pudding cannot reach the server. Check your internet connection and try again.” / „Pudding erreicht den Server nicht. Prüfe deine Internetverbindung und versuche es noch einmal.“ | “Oops! Something went wrong.” / „Ups! Da ist etwas schiefgelaufen.“ |
| Leave the jokes to the logo | “Your recipes in one place” / „Eure Rezepte an einem Ort“ | “Sweeten up your cooking!” / „Versüß dir das Kochen!“ |

## Google Play

The listing is in [`fastlane/metadata/android/`](../fastlane/metadata/android), in English (`en-US`) and German
(`de-DE`): title (at most 30 characters), short description (80), full description (4000), icon, feature graphic and
seven screenshots. The text files have no line break at the end, because Google Play would count it.

The pictures are generated, so change their sources and not the pictures. [`store/render.mjs`](store/render.mjs) puts
each capture in `store/captures/` into a phone, writes a headline and one line above it, and copies `store/icon.png`:

```sh
npm install --no-save playwright && npx playwright install chromium   # once
node brand/store/render.mjs
```

- **Headlines** are in `render.mjs`, in both languages. One thing per picture, said the way the app says it.
- **Captures** come from a phone with 1080 × 2400 pixels, as JPEG, with a household that looks lived in: real names, a few
  checked entries, recipes with photos. The photos must be free to use without credit (CC0 or public domain). The status
  bar is empty in a capture, because `render.mjs` draws the same time and icons on each.
- **Order:** the first three pictures are what people see in the search results, so they show the shopping list, the
  other lists and the recipes.

[`docs/releasing.md`](../docs/releasing.md) says how the listing gets to Google Play.
