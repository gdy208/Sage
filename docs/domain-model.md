# Sage Domain Model and Invariants

**Status:** draft for review; user's domain decisions incorporated

**Scope:** domain concepts, invariants, proposed SQLite shape, and unit-test plan for balance logic. This document specifies intent only; it does not implement SQL, migrations, repositories, or calculation functions.

## 1. Purpose

Define how Sage represents wallets, categories, opening balances, and income, expense, and transfer movements. Balances and statistics must be derived consistently from the persisted facts while preserving archived items in history.

## 2. Confirmed rules

- Sage is a local-first Expo mobile app using SQLite; no server or bank connection.
- Amounts are integer FCFA; display uses French formatting such as `10 000 F`.
- Each wallet has its own `opening_amount` and `opening_date`.
- Opening amount is a non-negative FCFA integer; zero is allowed. It is not income or a movement.
- Movements before that wallet's opening date are rejected. Its balance calculation ignores any movement before its opening date.
- Calculated wallet balances may be negative. The app must visibly warn on a wallet with a negative balance.
- A wallet's opening amount may be edited after movements exist. Before applying the edit, show confirmation of its resulting balance effect. Its opening date may not be moved later than its earliest movement.
- Income and expense belong to one wallet and one category of matching kind. Transfers move value between two distinct wallets and are excluded from income/expense totals.
- Archived wallets and categories are hidden from new-entry flows, remain available in history and statistics, and may be restored.
- Warn before archiving a wallet whose calculated balance is non-zero.
- Once used by a movement, a category's kind (`income` or `expense`) is immutable. Its name and emoji remain editable.
- “Today” means the device's local calendar date. Movement dates are local `YYYY-MM-DD` strings; `created_at` timestamps order same-day entries.
- Balances and totals are derived. Never store a derived balance as authoritative financial state.
- Business calculations are pure functions with unit tests. Repository documentation and code are English; all user-facing strings are French.

## 3. Domain entities

IDs are opaque stable identifiers. Exact generation is an implementation choice.

### Wallet

```ts
interface Wallet {
  id: WalletId;
  name: string;
  emoji: string;
  openingAmount: number; // FCFA integer >= 0
  openingDate: LocalDate; // wallet-specific local YYYY-MM-DD
  archived: boolean;
}
```

Current balance is derived, not stored. `openingAmount` and `openingDate` are the opening ledger facts for this wallet.

### Category

```ts
type CategoryKind = 'income' | 'expense';

interface Category {
  id: CategoryId;
  kind: CategoryKind;
  name: string;
  emoji: string;
  archived: boolean;
}
```

A category's kind is immutable once referenced by a movement; its name and emoji remain editable. Transfers have no category.

### Movement

```ts
interface MovementBase {
  id: MovementId;
  amount: number; // positive integer FCFA
  date: LocalDate; // local YYYY-MM-DD, not after local today
  createdAt: Timestamp; // timestamp for same-day ordering
  note?: string;
}

interface IncomeMovement extends MovementBase {
  type: 'income';
  walletId: WalletId;
  categoryId: CategoryId; // income category
}

interface ExpenseMovement extends MovementBase {
  type: 'expense';
  walletId: WalletId;
  categoryId: CategoryId; // expense category
}

interface TransferMovement extends MovementBase {
  type: 'transfer';
  sourceWalletId: WalletId;
  destinationWalletId: WalletId;
}

type Movement = IncomeMovement | ExpenseMovement | TransferMovement;
```

`date` is a calendar date, not a UTC instant. `createdAt` provides ordering within a local day; timestamp representation and deterministic tie-breaking remain implementation details.

## 4. Invariants

### Amounts and dates

1. A movement amount is a positive integer FCFA value; zero, negative, fractional, non-finite, or unsafe integer values are invalid.
2. A wallet opening amount is an integer FCFA value greater than or equal to zero.
3. All local dates must be valid Gregorian `YYYY-MM-DD` dates. A movement date may not be later than the device's local calendar date at validation time.
4. Each movement date must be greater than or equal to the opening date of every wallet it affects.
   - Income/expense: on or after that wallet's opening date.
   - Transfer: on or after both source and destination opening dates; equivalently, on or after the later of the two opening dates. This follows from rejecting pre-opening movements for either wallet.
5. Validation receives the current local date as an explicit input; pure calculation functions do not read the system clock.
6. The opening date may be moved earlier. It may not be moved later than the wallet's earliest movement date.
7. Same-day movement ordering uses `createdAt`; if timestamps tie, use a stable deterministic tie-breaker such as movement ID.

### Relationships and lifecycle

8. Income references one existing wallet and one existing income category.
9. Expense references one existing wallet and one existing expense category.
10. Transfer references two existing, distinct wallets and no category.
11. Archived items remain addressable by existing movements and are included in history and statistics, but cannot be selected for new movements. Restoring an item makes it available again for new entries.
12. A used wallet or category cannot be permanently deleted. Unused entities may be deleted. A pristine wallet's opening fields may be removed together with that wallet if it has no movements.
13. A category's kind cannot change while any movement references it; name and emoji may change without rewriting historical movement identity.
14. Editing opening amount is permitted. The proposed new amount must satisfy `>= 0`; before confirmation, calculate and show the effect on the wallet balance. The opening date is independently constrained by invariant 6.
15. Archiving a wallet does not change its computed balance. If the current calculated balance is non-zero, warn before archiving.

### Financial meaning

16. Income increases its wallet by its amount.
17. Expense decreases its wallet by its amount. A negative result is allowed and is surfaced as a visible wallet warning.
18. A transfer subtracts its amount from the source wallet and adds the same amount to the destination wallet.
19. Transfers do not change income totals, expense totals, or the sum of wallet balances.
20. Opening amounts affect wallet balances, but not income, expense, or monthly movement totals.
21. Archiving does not exclude a wallet or category from historical views or statistics.
22. No current wallet balance or aggregate is stored as authoritative state.

## 5. Proposed SQLite shape

This is a design proposal for issue #7, not implemented SQL. Use SQLite `INTEGER` for FCFA amounts, `TEXT` for dates/IDs/timestamps, foreign keys, and explicit `CHECK` constraints. Enable foreign-key enforcement for every connection.

### `wallets`

```text
id              TEXT PRIMARY KEY
name            TEXT NOT NULL
emoji           TEXT NOT NULL
opening_amount  INTEGER NOT NULL CHECK(typeof(opening_amount) = 'integer' AND opening_amount >= 0)
opening_date    TEXT NOT NULL -- canonical local YYYY-MM-DD; validate real date in app/domain layer
archived        INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0, 1))
created_at      TEXT NOT NULL
updated_at      TEXT NOT NULL
```

There is exactly one opening amount/date pair per wallet row. Do not create a movement row or income category for the opening amount. Do not add a cached current-balance column.

### `categories`

```text
id          TEXT PRIMARY KEY
kind        TEXT NOT NULL CHECK(kind IN ('income', 'expense'))
name        TEXT NOT NULL
emoji       TEXT NOT NULL
archived    INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0, 1))
created_at  TEXT NOT NULL
updated_at  TEXT NOT NULL
```

Enforce category-kind immutability after first use in the domain/repository transaction (and add a database trigger only if it is maintainable and covered by migration tests). Renaming/re-emojiing preserves the category ID.

### `movements`

```text
id                    TEXT PRIMARY KEY
kind                  TEXT NOT NULL CHECK(kind IN ('income', 'expense', 'transfer'))
amount                INTEGER NOT NULL CHECK(typeof(amount) = 'integer' AND amount > 0)
date                  TEXT NOT NULL -- local calendar YYYY-MM-DD
created_at            TEXT NOT NULL -- timestamp; stable same-day sort key
note                  TEXT
wallet_id             TEXT REFERENCES wallets(id) ON DELETE RESTRICT
category_id           TEXT REFERENCES categories(id) ON DELETE RESTRICT
source_wallet_id      TEXT REFERENCES wallets(id) ON DELETE RESTRICT
destination_wallet_id TEXT REFERENCES wallets(id) ON DELETE RESTRICT
```

A row-shape `CHECK` should require:

- income: `wallet_id` and `category_id` are non-null; transfer wallet fields are null;
- expense: `wallet_id` and `category_id` are non-null; transfer wallet fields are null;
- transfer: source and destination are non-null and distinct; `wallet_id` and `category_id` are null.

The domain/repository layer must additionally verify category kind, local-date validity and “not future,” movement date against each affected wallet opening date, and safe-integer input. Archive changes must never cascade-delete movements. SQLite `CHECK`s do not validate actual Gregorian dates; use domain validation and optionally deterministic SQLite functions only if deployment support is verified.

Indexes to evaluate for issue #7: `(wallet_id, date)`, `(source_wallet_id, date)`, `(destination_wallet_id, date)`, `(category_id, date)`, and `(date, created_at)`. Add only those justified by actual query patterns.

## 6. Derived calculations

For wallet `w` and local as-of date `D`:

```text
if D < w.openingDate:
  balance(w, D) = 0  // no tracked balance exists yet
else:
  balance(w, D) = w.openingAmount
                + income in w where w.openingDate <= date <= D
                - expenses in w where w.openingDate <= date <= D
                - transfers sent from w where both wallets' opening dates <= date <= D
                + transfers received by w where both wallets' opening dates <= date <= D
```

A transfer is only valid from the later of the source and destination opening dates, so both wallets enter the calculation on the same movement date. No movement before either wallet's opening date is accepted.

For a calendar month:

```text
incomeTotal(month)  = sum(income movements dated in month)
expenseTotal(month) = sum(expense movements dated in month)
net(month)          = incomeTotal(month) - expenseTotal(month)
```

Transfers and opening amounts are excluded from movement totals. `net(month)` is the month's net movement, not the current balance. Archived records remain included. A negative derived wallet balance sets the wallet's negative-balance warning state; the warning itself is presentation state, not stored financial state.

## 7. Unit-test plan for pure balance logic (issue #8)

Write tests against pure calculation functions, passing wallets, movements, and an explicit local `asOfDate`. No SQLite, device clock, UI, or Expo runtime should be needed.

1. Opening amount only: opening balance is returned on and after `openingDate`; opening amount zero returns zero.
2. Before opening: balance is zero for `asOfDate < openingDate`; no pre-opening movement can be applied.
3. Opening date boundary: a movement on the opening date is included; the previous date is rejected by validation.
4. Income: adds to only the referenced wallet.
5. Expense: subtracts from only the referenced wallet.
6. Negative balance: expense larger than available funds yields a negative balance without clamping; derived warning predicate is true only for a negative result.
7. Transfers: subtract from source and add to destination equally; aggregate wallet balances are unchanged by the transfer.
8. Transfer opening boundary: reject a transfer before either wallet opens; include it on/after the later of the two opening dates.
9. As-of cutoff: movements after the requested as-of date do not affect that historical balance.
10. Multiple wallets: movements affect only their participant wallets; unrelated wallet balances remain unchanged.
11. Same-day ordering: order records by `createdAt` and stable tie-breaker, while date-based end-of-day balances include all same-day movements regardless of order.
12. Opening-amount edit impact: changing the amount recomputes current and historical-from-opening-date balances by the exact difference, without changing income/expense totals.
13. Opening-date edit constraint: allowing an earlier opening date recomputes the affected historical/as-of balances without modifying movements or income/expense totals; reject a later date than the wallet's earliest movement.
14. Archive behavior: archive/restore does not change any balance or historical statistics.
15. Empty inputs: known wallet with no movements returns opening amount on/after its opening date; no unknown wallet silently receives a fabricated balance.
16. Totals exclusions: opening amounts and transfers never change income/expense totals; income/expense movements do.
17. Property-style conservation: for every valid transfer between known wallets, source delta + destination delta is zero.

Separately, validation tests (issue #9) should prove that opening amounts allow zero but not negative/fractional values; movement amounts must be positive integers; local `YYYY-MM-DD` validation uses the injected device-local today; and movement dates before any affected wallet's opening date or after today are rejected.

## 8. Remaining implementation details to decide

- Whether to impose a product-level upper limit for integer FCFA amounts beyond JavaScript's safe-integer constraint.
- Whether wallet/category names must be unique. Stable IDs permit duplicates; recommendation is to allow duplicate names.
- Maximum note length and whether `created_at`/`updated_at` are needed for all entities beyond movements.
- The exact timestamp representation and stable same-time tie-breaker; recommendation: UTC ISO-8601 timestamp plus movement ID.
- Whether to audit opening amount corrections beyond the required pre-save confirmation.

## 9. Out of scope and follow-ups

- Issue #7: implement and migrate the SQLite schema after review of the proposed shape.
- Issue #8: implement pure balance/totals functions and tests from section 7.
- Issue #9: implement amount/date validation and French formatting.
- UI, recurring movements, multi-currency, synchronization, accounts, bank connections, and authentication remain out of scope.
- Resolve any detail that changes stored relationships or balance meaning before its implementation issue begins.
