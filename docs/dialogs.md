# Dialogs: audit and concept

As of December 26, 2026. This is a proposal, nothing of it is implemented yet.

## Summary

Most dialogs already behave the same: X, tap outside and back all close them. The inconsistency comes from three sheets
that are older than the shared `Sheet` component and never moved to it, and from questions that skip the shared
`confirm()`. On top of that, closing a dialog sometimes saves, sometimes discards, and never says which.

The proposal is one rule for all of them:

> **X, tap outside and back always work and always do the same.** There is no “Done” and no “Cancel” in a sheet.
> A button at the bottom does something and says what.

## How it was checked

All sheets but two, and 6 of the 11 questions, were opened in the web app with the Firebase emulator, at phone size, and closed in each
possible way. Twelve were repeated at desktop size, with the same result. Not covered this way:

- **Android and iOS were not run.** Escape in the browser takes the same path as Android's back button
  (`onRequestClose`). What is said about Android's native questions comes from the source of React Native.
- Two sheets and the other questions were only read in the code. The sheets are the new items in the import review and feedback after a crash. Both use `Sheet`.

## What is inconsistent today

### 1. Three sheets have no X and ignore a tap outside

![Four sheets and how each of them can be closed](screenshots/dialogs/today-exits.png)

![The same on a desktop](screenshots/dialogs/today-desktop.png)

`Sheet` always has a title, an X and closes on a tap outside. `PersonSheet`, `AssignmentSheet` and `WelcomeSheet` build
on the bare `SheetFrame` instead, where closing on a tap outside is optional (`onPressOutside`). None of them passes it.

### 2. Closing can mean save or discard

| | Closing without the button |
|---|---|
| Person: change the name | saves |
| Rename a household, item, label or list | discards |
| Item of an ingredient | discards, although the tapped item already has its check mark |
| Give feedback | keeps the text for the next time |
| Import recipes | discards the pasted text without asking |
| Edit several items | discards all choices without asking |

The last two hurt most: a stray tap next to the sheet is enough.

### 3. The same task works differently in two places

![Renaming and choosing an item, each in two places](screenshots/dialogs/today-steps.png)

- Renaming from a menu is a step with a back arrow for items, but a dead end for labels and lists.
- Choosing an item takes one tap on the shopping list, but a tap and “Done” in a recipe.

### 4. Some questions cannot be dismissed on Android

React Native only lets a question be dismissed by back or a tap outside if it is `cancelable`. `confirm()` sets that, but
5 of the 11 questions call `Alert.alert` directly and do not: leave household, remove person, delete account, unsaved
recipe, and delete from the recipe form. “Delete recipe?” is therefore dismissible when asked from the recipe, but not
when asked from its form. The same goes for the 18 messages with only an “OK”. In the browser, all of them can be dismissed.

### 5. Smaller differences

- Destructive actions are a red row set apart at the end (menus), a red button (person, invitation), or a red button
  *between* “Done” and “Cancel” (item of an ingredient).
- The title is 20 px, 24 px (welcome) or missing (person).
- Rows that lead to a further step have a chevron in the item menu, but not in the menus of labels and lists.
- In the browser, no sheet has a name for screen readers, they only hear “dialog”.

## Concept

![The affected dialogs after the change, from a prototype](screenshots/dialogs/concept.png)

### Three kinds of dialogs

| Kind | For | When it saves | Button at the bottom |
|---|---|---|---|
| **Live sheet** | Looking something up, menus, choosing, settings of one thing | Immediately, on every tap | None, or the most likely next action (“Check off”) |
| **Form sheet** | Input that only makes sense as a whole | Only with the button | One, with a verb: “Save”, “Apply”, “Send”, “Import” |
| **Question** | Before something that cannot be undone or affects other things | With the answer | “Cancel” and a verb |

A sheet is either live or a form, never both. That answers “is this saved?”: with a “Save” button not yet, without one already.

### Rules

1. **Closing:** X, tap outside and back (Escape) are always available and equivalent. Only while something is being
   saved are all of them off together.
2. **Steps:** a further step in a sheet has a back arrow on the left. Back goes one step back, X and tap outside close everything.
3. **No buttons that only close:** no “Done”, “Cancel” or “Close” in sheets. A button that names a real choice may stay
   (“Start without old lists”), as may “Done” at the end of the sorting run, where it takes the place of “Next”.
4. **Choosing one thing closes the sheet.** Switches and choosing several do not.
5. **Unsaved input:** if closing would lose more than one short field, all ways out ask “Discard changes?” with “Keep
   editing” and “Discard”. This affects editing several items and importing recipes. Renaming does not ask. Feedback
   keeps its text as it does now.
6. **Header:** always a title that names the thing or the task, 20 px, and the X on the right.
7. **Destructive actions** are the last row, red and set apart, never next to the main button.
8. **Questions** always go through `confirm()`. Dismissing one means “Cancel”.

### What changes for each dialog

| Dialog | X | Tap outside | Back | Change |
|---|---|---|---|---|
| Person | – | – | saves | Live sheet: name as title, X, actions as rows, no “Done” |
| Item of an ingredient | – | – | discards | Live sheet: a tap assigns and closes; no “Done”, no “Cancel” |
| Welcome | – | – | ✓ | X. Buttons stay, they name a real choice |
| Import old lists | – | – | ✓ | X instead of “Cancel” |
| Edit several items | ✓ | ✓ | ✓ | Asks before discarding |
| Import recipes | ✓ | ✓ | ✓ | Asks before discarding |
| Label menu → rename, merge | ✓ | ✓ | closes | Steps with a back arrow, chevrons in the menu |
| List menu → rename | ✓ | ✓ | closes | Step with a back arrow, chevron in the menu |
| Add someone → without the app, invitation | ✓ | ✓ | closes | Steps with a back arrow. The invitation keeps only the X: it already exists |
| Households → new household | ✓ | ✓ | closes | Step with a back arrow |
| Invitation | ✓ | ✓ | ✓ | “Withdraw” as a row set apart |
| 5 questions, 18 messages via `Alert.alert` | | Android: – | Android: – | Through `confirm()` or a new `notify()`, both dismissible |
| Item with its steps, sorting run, which one stays, rename household, give feedback, language, recipe menu, share, export, item settings | ✓ | ✓ | ✓ | None |

### Keeping it consistent

- `SheetFrame` loses `onPressOutside`. It takes `onClose` and optionally `onBack`, and decides itself what each way out
  does. Forgetting one is then no longer possible.
- `Sheet` gets `unsaved` (asks before closing) and `busy` (cannot be closed).
- ESLint forbids importing `Alert` outside of `src/ui`.
- The rules above move to section 6.5 of the [specification](specification.md).

### Order

1. **Ways out:** the three sheets, `SheetFrame`, `confirm()` and `notify()`. Solves most of what is noticeable.
2. **Unsaved input:** editing several items, importing recipes.
3. **Steps:** menus of labels and lists, adding someone, households.
4. **Details:** destructive rows, names for screen readers, ESLint rule.

## Decisions to make

1. **May a tap outside close the welcome?** It only appears once, so a stray tap loses the introduction. Proposed: yes,
   without an exception. The import stays available in the settings, and back already closes it today.
2. **Ask or remember for unsaved input?** Remembering, as feedback does, never interrupts, but old input then shows up
   again unexpectedly. Proposed: ask.

## Found along the way

Not about how dialogs close in general, but worth fixing:

- Closing the export of several recipes ends the selection, even if nothing was exported. Editing several items keeps it.
- “Withdraw invitation” happens at once, with neither a question nor “Undo”.
- The welcome says the import is available later “in the Household tab”. It is in the settings.
- From the code, not tried: closing “Import recipes” while a link is loading does not stop it. Once loaded, the app still
  opens the draft.
