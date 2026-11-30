import type { Timestamp } from './time';

/**
 * Pure balance and totals calculations (docs/domain-model.md, section 6).
 *
 * Every function here is pure: all inputs are explicit, the system clock is
 * never read, and nothing touches SQLite, the UI, or French display strings.
 * Amounts are integer FCFA. As defensive guards, a malformed local date or an
 * unsafe amount throws an `Error` instead of producing a misleading number.
 * Rules that need an injected "today" (future dates, pre-opening rejection)
 * belong to validation in issue #9; these functions only apply the documented
 * calculation windows, so a movement dated before a wallet's opening date is
 * ignored rather than rejected here.
 */

/** Local calendar date, canonical `YYYY-MM-DD` (section 3). */
export type LocalDate = string;

/** Calendar month key, canonical `YYYY-MM`. */
export type YearMonth = string;

/** Opaque wallet identifier (section 3). */
export type WalletId = string;

/** Opaque category identifier (section 3). */
export type CategoryId = string;

/** Opaque movement identifier (section 3). */
export type MovementId = string;

/** Wallet, mirroring docs/domain-model.md section 3. */
export interface Wallet {
  readonly id: WalletId;
  readonly name: string;
  readonly emoji: string;
  readonly openingAmount: number;
  readonly openingDate: LocalDate;
  readonly archivedAt: Timestamp | null;
}

/** Fields shared by every movement (section 3). */
export interface MovementBase {
  readonly id: MovementId;
  readonly amount: number;
  readonly date: LocalDate;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly note?: string;
}

/** An income movement: increases `walletId` by `amount` (invariant 16). */
export interface IncomeMovement extends MovementBase {
  readonly type: 'income';
  readonly walletId: WalletId;
  readonly categoryId: CategoryId;
}

/** An expense movement: decreases `walletId` by `amount` (invariant 17). */
export interface ExpenseMovement extends MovementBase {
  readonly type: 'expense';
  readonly walletId: WalletId;
  readonly categoryId: CategoryId;
}

/** A transfer: subtracts from the source and adds to the destination (invariant 18). */
export interface TransferMovement extends MovementBase {
  readonly type: 'transfer';
  readonly sourceWalletId: WalletId;
  readonly destinationWalletId: WalletId;
}

export type Movement = IncomeMovement | ExpenseMovement | TransferMovement;

/** Income, expense, and net movement for one calendar month (section 6). */
export interface MonthTotals {
  readonly income: number;
  readonly expense: number;
  readonly net: number;
}

/**
 * Income and expense attributed to one category. Transfers carry no category
 * and are never represented here.
 */
export interface CategoryTotals {
  readonly categoryId: CategoryId;
  readonly income: number;
  readonly expense: number;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

/**
 * Whether `value` is a real Gregorian local date in canonical `YYYY-MM-DD`
 * form. Pure and clock-free, so tests and later validation (issue #9) can
 * reuse it without an injected "today".
 */
export function isValidLocalDate(value: LocalDate): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    return false;
  }
  return day >= 1 && day <= daysInMonth(year, month);
}

function requireValidDate(value: LocalDate, context: string): void {
  if (!isValidLocalDate(value)) {
    throw new Error(`balances: invalid ${context}: "${value}"`);
  }
}

function requireValidMonth(month: YearMonth): void {
  if (!MONTH_PATTERN.test(month)) {
    throw new Error(`balances: invalid month: "${month}"`);
  }
}

function requireSafeAmount(amount: number, context: string): void {
  if (!Number.isSafeInteger(amount)) {
    throw new Error(`balances: unsafe amount for ${context}: ${amount}`);
  }
}

function validateWallet(wallet: Wallet): void {
  requireValidDate(wallet.openingDate, `wallet "${wallet.id}" openingDate`);
  requireSafeAmount(wallet.openingAmount, `wallet "${wallet.id}" openingAmount`);
}

function validateMovement(movement: Movement): void {
  requireValidDate(movement.date, `movement "${movement.id}" date`);
  requireSafeAmount(movement.amount, `movement "${movement.id}"`);
}

/** Parse a UTC ISO-8601 timestamp for ordering; rejects unparsable values. */
function parseTimestamp(value: Timestamp, movementId: MovementId): number {
  const milliseconds = Date.parse(value);
  if (Number.isNaN(milliseconds)) {
    throw new Error(`balances: invalid createdAt in movement "${movementId}": "${value}"`);
  }
  return milliseconds;
}

function isInMonth(movement: Movement, month: YearMonth): boolean {
  return movement.date.slice(0, 7) === month;
}

interface PreparedInputs {
  readonly walletById: ReadonlyMap<WalletId, Wallet>;
  readonly movements: readonly Movement[];
}

/**
 * Validate the shared inputs once. A transfer must reference wallets present
 * in `wallets`, because its effect depends on both opening dates (section 6).
 */
function prepare(wallets: readonly Wallet[], movements: readonly Movement[]): PreparedInputs {
  for (const wallet of wallets) {
    validateWallet(wallet);
  }
  for (const movement of movements) {
    validateMovement(movement);
  }
  const walletById = new Map<WalletId, Wallet>();
  for (const wallet of wallets) {
    walletById.set(wallet.id, wallet);
  }
  for (const movement of movements) {
    if (movement.type !== 'transfer') {
      continue;
    }
    requireWallet(walletById, movement, movement.sourceWalletId);
    requireWallet(walletById, movement, movement.destinationWalletId);
  }
  return { walletById, movements };
}

function requireWallet(
  walletById: ReadonlyMap<WalletId, Wallet>,
  movement: TransferMovement,
  walletId: WalletId,
): Wallet {
  const wallet = walletById.get(walletId);
  if (!wallet) {
    throw new Error(`balances: transfer "${movement.id}" references unknown wallet "${walletId}"`);
  }
  return wallet;
}

/**
 * Section 6 balance formula for one wallet:
 *
 * - `asOfDate` before the opening date yields 0 (no tracked balance yet).
 * - Otherwise: opening amount, plus income, minus expense, plus transfers
 *   received, minus transfers sent, counting only movements dated on/after
 *   the wallet's opening date and on/before `asOfDate`.
 * - A transfer is counted only when the date is also on/after the
 *   counterpart's opening date (section 6: both wallets open on the same
 *   movement date).
 * - Negative results are legal; nothing is clamped (invariant 17).
 *
 * Input validation is assumed to have run through `prepare`.
 */
function balanceFor(wallet: Wallet, asOfDate: LocalDate, inputs: PreparedInputs): number {
  if (asOfDate < wallet.openingDate) {
    return 0;
  }
  let balance = wallet.openingAmount;
  for (const movement of inputs.movements) {
    if (movement.date < wallet.openingDate || movement.date > asOfDate) {
      continue;
    }
    if (movement.type === 'income') {
      if (movement.walletId === wallet.id) {
        balance += movement.amount;
      }
    } else if (movement.type === 'expense') {
      if (movement.walletId === wallet.id) {
        balance -= movement.amount;
      }
    } else {
      const isSource = movement.sourceWalletId === wallet.id;
      const isDestination = movement.destinationWalletId === wallet.id;
      if (!isSource && !isDestination) {
        continue;
      }
      const counterpartyId = isSource ? movement.destinationWalletId : movement.sourceWalletId;
      const counterparty = requireWallet(inputs.walletById, movement, counterpartyId);
      if (movement.date < counterparty.openingDate) {
        continue;
      }
      if (isSource) {
        balance -= movement.amount;
      }
      if (isDestination) {
        balance += movement.amount;
      }
    }
  }
  return balance;
}

/**
 * Derived balance of one wallet as of a local date (section 6).
 *
 * @param wallets every wallet known to the caller; transfers are resolved
 *   against this list and must reference wallets present in it.
 * @param movements every movement known to the caller.
 * @param walletId the wallet to compute; an unknown id throws rather than
 *   fabricating a balance.
 * @param asOfDate explicit local `YYYY-MM-DD` cutoff; never read from a clock.
 * @throws when `asOfDate`, a movement date, or a wallet opening date is not a
 *   valid local date, when an amount is not a safe integer, or when
 *   `walletId` is unknown.
 */
export function computeBalance(
  wallets: readonly Wallet[],
  movements: readonly Movement[],
  walletId: WalletId,
  asOfDate: LocalDate,
): number {
  requireValidDate(asOfDate, 'asOfDate');
  const inputs = prepare(wallets, movements);
  const wallet = inputs.walletById.get(walletId);
  if (!wallet) {
    throw new Error(`balances: unknown wallet id "${walletId}"`);
  }
  return balanceFor(wallet, asOfDate, inputs);
}

/**
 * Derived balance of every wallet in `wallets` as of `asOfDate`, keyed by
 * wallet id. Archived wallets are included: archiving never changes a
 * balance (invariant 15).
 *
 * @throws with the same rules as {@link computeBalance}.
 */
export function computeAllBalances(
  wallets: readonly Wallet[],
  movements: readonly Movement[],
  asOfDate: LocalDate,
): Record<WalletId, number> {
  requireValidDate(asOfDate, 'asOfDate');
  const inputs = prepare(wallets, movements);
  const balances: Record<WalletId, number> = {};
  for (const wallet of wallets) {
    balances[wallet.id] = balanceFor(wallet, asOfDate, inputs);
  }
  return balances;
}

/**
 * Income, expense, and net totals for one calendar month (section 6).
 *
 * Transfers are excluded, and opening amounts are not movements, so neither
 * can change these totals (invariant 19 and 20). Archived records remain
 * included (invariant 21).
 *
 * @param month canonical `YYYY-MM` key.
 * @throws when `month` or any movement date/amount is invalid.
 */
export function computeMonthTotals(
  movements: readonly Movement[],
  month: YearMonth,
): MonthTotals {
  requireValidMonth(month);
  let income = 0;
  let expense = 0;
  for (const movement of movements) {
    validateMovement(movement);
    if (!isInMonth(movement, month)) {
      continue;
    }
    if (movement.type === 'income') {
      income += movement.amount;
    } else if (movement.type === 'expense') {
      expense += movement.amount;
    }
    // Transfers carry no category and are excluded from movement totals.
  }
  return { income, expense, net: income - expense };
}

/**
 * Per-category income and expense totals, optionally restricted to one
 * calendar month. Transfers are excluded because they have no category.
 * Results are sorted by category id so output order never depends on input
 * order.
 *
 * @param month optional canonical `YYYY-MM` key.
 * @throws when `month` or any movement date/amount is invalid.
 */
export function computeCategoryTotals(
  movements: readonly Movement[],
  month?: YearMonth,
): CategoryTotals[] {
  if (month !== undefined) {
    requireValidMonth(month);
  }
  const totalsByCategory = new Map<CategoryId, { income: number; expense: number }>();
  for (const movement of movements) {
    validateMovement(movement);
    if (month !== undefined && !isInMonth(movement, month)) {
      continue;
    }
    if (movement.type === 'transfer') {
      continue;
    }
    const totals = totalsByCategory.get(movement.categoryId) ?? { income: 0, expense: 0 };
    if (movement.type === 'income') {
      totals.income += movement.amount;
    } else {
      totals.expense += movement.amount;
    }
    totalsByCategory.set(movement.categoryId, totals);
  }
  return [...totalsByCategory.entries()]
    .map(([categoryId, totals]) => ({
      categoryId,
      income: totals.income,
      expense: totals.expense,
    }))
    .sort((a, b) => (a.categoryId < b.categoryId ? -1 : a.categoryId > b.categoryId ? 1 : 0));
}

/**
 * Deterministic movement ordering (invariant 7): date ascending, then
 * `createdAt` ascending, then movement id ascending as the stable tie-breaker
 * for equal timestamps. Returns a new array; the input is not mutated.
 *
 * Date-based calculations never depend on this order, but ledgers and
 * same-day histories do.
 *
 * @throws when a movement date/amount is invalid or a `createdAt` timestamp
 *   cannot be parsed.
 */
export function sortMovements(movements: readonly Movement[]): Movement[] {
  const stamped = movements.map((movement) => {
    validateMovement(movement);
    return { movement, createdAtMs: parseTimestamp(movement.createdAt, movement.id) };
  });
  stamped.sort((a, b) => {
    if (a.movement.date !== b.movement.date) {
      return a.movement.date < b.movement.date ? -1 : 1;
    }
    if (a.createdAtMs !== b.createdAtMs) {
      return a.createdAtMs - b.createdAtMs;
    }
    if (a.movement.id !== b.movement.id) {
      return a.movement.id < b.movement.id ? -1 : 1;
    }
    return 0;
  });
  return stamped.map((entry) => entry.movement);
}

/**
 * Warning predicate for a derived balance (section 7, case 6): true only for
 * a negative result. Zero and positive balances are healthy.
 */
export function isNegativeBalance(balance: number): boolean {
  return balance < 0;
}

/**
 * Whether `wallet.openingDate` may be edited to `newOpeningDate` (invariant
 * 6): the new date must be a valid local date and must not fall after the
 * wallet's earliest movement. Movements of other wallets do not constrain
 * this wallet. Returns `false` for an invalid date instead of throwing so
 * callers can treat it as a form-level check.
 *
 * @throws when a movement date or amount affecting the wallet is invalid.
 */
export function isOpeningDateAllowed(
  wallet: Wallet,
  movements: readonly Movement[],
  newOpeningDate: LocalDate,
): boolean {
  if (!isValidLocalDate(newOpeningDate)) {
    return false;
  }
  for (const movement of movements) {
    validateMovement(movement);
    const affectsWallet =
      movement.type === 'transfer'
        ? movement.sourceWalletId === wallet.id || movement.destinationWalletId === wallet.id
        : movement.walletId === wallet.id;
    if (affectsWallet && movement.date < newOpeningDate) {
      return false;
    }
  }
  return true;
}
