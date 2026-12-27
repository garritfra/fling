# Savings

As of December 28, 2026. All names and amounts in the pictures are made up.

## Summary

The module answers three questions about a household's savings:

1. **How far are we?** Progress of every goal.
2. **How much is still free?** Money that no goal needs, in total and per account.
3. **What do we have to do?** What is planned for this month, who still has to add how much, and one button to do it.

It replaces a spreadsheet with accounts, goals and a table that assigns money from accounts to goals. That idea is good and
stays. What changes is that nobody has to maintain the table and its formulas anymore.

> **Every euro in an account belongs to exactly one goal, or it is free.** Total = in goals + free, always. The app
> computes all three, so they cannot contradict each other.

## What is hard with a spreadsheet

| In the spreadsheet | In Fling |
|---|---|
| Totals are formulas over fixed rows. A new row is left out or counted twice, and nobody notices | Everything is computed from what was recorded |
| A new balance and its assignments are changed in different places | One run: type in balances, share out what is new |
| Money for one goal from three accounts needs three rows | One amount, the app takes it from several accounts |
| Paying a bill lowers the savings, so progress seems to go backwards | What is paid still counts as progress |
| Something due every year becomes one goal per year | One goal with planned payments |
| Bills to expect are hidden in a note | Planned payments, with a date and whether they are covered |
| Only the current state, no history | Who changed what and when, with undo |
| Any amount can be typed over | The same: every amount can be changed at any time, and the rest adjusts |

## Terms

| English | German | Meaning |
|---|---|---|
| Savings | Sparen | The module and its tab |
| Account | Konto | Where money is: a bank account, cash, shares |
| Goal | Ziel | What money is for |
| In goals | In Zielen | Money that is meant for something |
| Free | Frei | The rest of an account |
| Planned payment | Geplante Zahlung | A bill that a goal will have to pay |
| Reserve | Rücklage | A goal that is filled up again after using it |

“Locked” is avoided, because it sounds like a fixed-term deposit. The money can be freed up at any time.

## Screens

### Overview

![Goals, accounts, and the overview in dark mode](screenshots/savings/overview.png)

![Goals and accounts next to each other in a large window](screenshots/savings/web.png)

- The largest number is what is **free**, because that is what decides whether something is affordable. Right below it is whose
  money that is. The bar shows the share that is in goals.
- **This month:** what is planned for all goals together, how much of it is there, and who still has something to do. “Share
  out” does it, with the amounts filled in. Free money can be shared out at any time, not only after an update.
- “Balances from 1 Dec” says how current everything is. After five weeks, updating them becomes the main button. There is no notification.
- Below it, the same money from two sides: **Goals** with their progress and **Accounts** with what is free in each. Large
  windows show both next to each other. Both are in sections: “Together” first, then one per person.
- Goals are sorted by when they need their money. Each says what is to do this month, otherwise when it will probably be reached. Goals that
  are full come last and take one line.
- **Month by month** shows how the savings developed. A tap on a month shows its amounts.

### Changing amounts

![Changing one goal in all accounts, one account with all goals, and an entry from the history](screenshots/savings/amounts.png)

Every amount can be typed over, as in a spreadsheet. There are two views of the same table:

- **On a goal, “Where it is”:** one row of the table, the goal in all accounts.
- **On an account, “What it is for”:** one column, the account with all goals.

Tapping an amount opens it with the cursor in that field. All others are fields as well, so one sheet is enough to correct an
amount, to move money (less in one field, more in another) or to free it up (less, or empty). Next to each field is what is
still free, updated while typing. More than that cannot be saved. Balances stay as they are.

What is saved are the differences, as one entry in the history. **The entries in the history can be changed, too:** each
amount, typed-in balances, a note, or the whole entry deleted. Only money that was used since cannot be taken away this way:
the later entry has to be changed first.

### Sharing a goal

![Who saves how much, any ratio, and adding money for one person's part](screenshots/savings/split.png)

A goal that is for everyone can be split in a fixed ratio: half each, a third and two thirds, or any numbers, e.g. the
incomes. The page of the goal then shows how far each person is, and what they still have to save this month.

- **Money counts for whoever the account belongs to.** A shared account counts for everyone by their share. If that is wrong,
  e.g. for a present that is in the other person's account, it can be chosen when adding money and changed later in the history.
- It keeps counting for the same person when it moves to another account or pays a bill.
- **Whoever is behind saves more per month**, so that everybody arrives at the same time.
- “Share out” takes everybody's part from their own accounts, then from shared ones. It never suggests that one steps in for the
  other. Typing in more than someone has does allow it.
- The ratio can be changed at any time. What everybody has saved stays the same, only their targets change.

### Monthly update

![Typing in balances, sharing out what is new, and the result](screenshots/savings/update.png)

The most frequent task, so it is one run without detours:

1. **Type in balances.** All accounts on one page, prefilled, only change what differs. Fields can calculate (`5200+350`). Number pads have no plus, so there is one above the keyboard.
2. **Where did it go?** Only if an account has less than before, see “When money is missing”.
3. **Share out free money.** Only if there is more than before. Suggested is what each goal needs this month, less what
   it already got. All amounts can be changed. The balances are saved already, so closing the sheet leaves the money free.

If nothing has changed, one tap says so, and the date moves on.

Interest needs no special case: it raises the balance and is free until someone uses it.

### Goal

![A goal, paying one of its bills, and the goal afterwards](screenshots/savings/goal.png)

- **Add money:** type an amount or tap “this month” or “the rest”. The sheet shows what it does to the goal before it is saved. The app chooses the account; if it does not have enough
  that is free, the rest comes from the next one. Tapping an account puts it first. “New money” is for a transfer that just arrived: the balance goes up as well.
- **Pay from it:** the money leaves the account and the goal, but still counts as progress (the light part of the bar).
  If the balance was updated after paying already, a switch says so.
- **Planned payments:** what the goal will have to pay and when. Its money covers them by date, so it is clear which ones
  are safe. “Pay” settles one, tapping it changes or deletes it. Without a target of its own, a goal's target is their sum. For
  what is paid, the real amount counts.
- **Pace:** with a date, the goal says how much a month is needed. For planned payments, it is the amount that covers each of
  them in time. Without a date, a fixed monthly amount can be set, and the goal says when that gets there. The amount is computed from the start of the month,
  so it stays the same while adding money.
- **Outlook:** what was added in the last three months says when the goal will be reached, and whether that is too late. The
  month a goal was created in does not count, because that is when everything that was already there is typed in.
- Amount and date are both optional. A goal without an amount just collects.
- **⋮:** edit, change amounts, close. Closing frees what is left and keeps the history. Closed goals are at the end of the
  overview and can be opened again. A goal that nothing was recorded for is deleted instead.

![Creating a goal, how it grew month by month, and reaching it](screenshots/savings/outlook.png)

**Reaching a goal** is worth a moment: a sheet says so, and since when it was saved for. It shows up for everyone who is looking
at the savings when the last bit is added. With reduced motion, nothing moves.

A **reserve**, e.g. an emergency fund, works the other way around: using it is not progress. The button says “Take money
out”, and the goal opens again until it is full.

### When money is missing

![A balance that dropped, the shortfall on the overview, and settling it](screenshots/savings/shortfall.png)

If a balance drops, the app asks what the money was for: free money, or one of the goals in this account. If free money
covers it, that is preselected. Otherwise nothing is guessed: “Not sure yet” is always possible, and the overview shows what
is missing until it is settled. If another account went up in the same update, “Moved to …” is offered as well, and
the goal's money moves along. From the overview, “Something else” leads to all amounts of the account.

A shortfall never blocks anything. It also occurs when shares lose value, or when two people used the same free money offline.

### Start

The empty tab says in three steps what the module does. It starts with the accounts and their balances, several in a row, then come
the goals. A new goal says right away what its amount and date mean per month. It gets an icon that fits its name, which can be changed. Then it asks how much of it is
already there, in all accounts that have free money. There is no import of spreadsheets: they all look different, and typing in a few accounts and goals once takes
less time than checking an import.

## Rules

1. **Never from someone else's account by itself.** The app takes money for a goal from accounts that belong to the same person
   (or to everyone, for a shared goal), to someone who has a part in the goal, or that already hold money for it. All others can be chosen by hand.
2. **Nothing is shared out without a tap.** The app only suggests.
3. **Only what is free can be added to a goal**, unless it is new money.
4. Amounts are stored in cents. The overview shows whole euros, details show cents if there are any.
5. Everything can be undone, also later by changing or deleting it in the history.

## Data model

```
households/{householdId}
  savingsAccounts/{accountId}
  savingsGoals/{goalId}
  savingsEntries/{entryId}
```

```ts
interface SavingsAccount {
  name: string;
  personId?: string;           // missing: belongs to everyone
  note?: string;
  closedAt?: Timestamp;        // only once no goal has money in it
  createdAt: Timestamp;
}

interface SavingsGoal {
  name: string;
  personId?: string;
  shares?: Record<string, number>;  // personId -> parts, e.g. 1 and 2; only without personId
  icon?: string;               // missing: chosen by name
  target?: number;             // cents; missing: sum of the payments, or open
  due?: string;                // 'YYYY-MM'
  monthly?: number;            // cents; set by hand instead of computed
  reserve?: boolean;
  payments?: { id: string; name: string; amount: number; due?: string }[];
  note?: string;
  closedAt?: Timestamp;
  createdAt: Timestamp;
}

interface SavingsEntry {       // one thing that happened
  lines: SavingsLine[];
  balances?: Record<string, number>;  // accountId -> what the bank says, after the lines
  note?: string;
  at: Timestamp;
  createdBy: string;           // personId
}

interface SavingsLine {        // changes how much of an account is meant for a goal
  accountId: string;
  goalId: string;
  amount: number;              // cents, into the goal or (negative) out of it
  external?: boolean;          // the money also came into the account or left it
  paid?: boolean;              // spent on the goal, still counts as progress
  paymentId?: string;
  personId?: string;           // whose part of a split goal it is, if not the owner's of the account
}
```

| Action | Lines |
|---|---|
| Add 100 from free money | +100 |
| Add 100 of new money | +100 `external` |
| Pay 100 | −100 `external`, `paid` |
| Pay 100, balance already updated | −100 `paid` |
| Take 100 out of a reserve | −100 `external` |
| Free up 100 | −100 |
| Move 100 to another account or goal | −100 and +100 |
| Update a balance | none, only `balances` |

- **In a goal** = sum of its lines. **Balance** = the last typed-in balance plus all `external` lines since. **Free** = balance − in goals.
  **Progress** = (in the goal + paid) / target. None of it is stored (ground rule 2 of the
  [specification](specification.md)).
- **A balance is stored as typed in, not as a difference.** If two people update the same account offline, the same balance
  is entered twice, which does no harm. Two differences would add up.
- **Who saved what** in a split goal is computed as well, so changing the ratio or an entry later also corrects the past.
- What an entry is called in the history follows from its lines, so it still fits after changing it.
- An entry is one document, so an action is saved completely or not at all, also offline. No transactions are needed. Undo
  deletes the document.
- Accounts and goals are closed instead of deleted once there are entries for them. Closed accounts no longer count, and
  whatever is left in a closed goal (e.g. added offline by someone else) is free.

## How it fits into Fling

- **Off by default.** `savings` in `activeModules`, turned on per household. The switch says that all members will see all
  amounts. Turning it off hides the tab and keeps the data.
- **Navigation:** a fifth tab, which is the most a phone has room for. The meal plan then needs a place inside “Recipes”.
- **Who sees it:** all members, as with everything in a household. The invitation says so when the module is on, because
  whoever joins later sees everything too.
- **Security rules:** the rule for collections of a household covers these, too. Guests of a shared list see nothing of them.
- **Assistants, widget, notifications and links** get nothing from this module.
- **Code:** `src/modules/savings/`. `ledger.ts` has the rules, `shares.ts` those for split goals, and `outlook.ts` looks back and ahead, all without
  Firestore or UI. `api.ts` is the
  only file that writes.

## Not part of it

- Connecting to banks, or importing transactions
- Expenses, budgets and who owes whom. That is the separate module “Finances/debts” in the specification. Debts are not
  accounts either
- Goals or accounts that only some members can see
- Share prices, returns, interest forecasts
- More than one currency. It starts with euros

## Later, if it is missed

A monthly reminder, hiding amounts, export, a usual ratio for the whole household.
