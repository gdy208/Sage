import type { Timestamp } from './time';

/**
 * Machine-readable domain validation (docs/domain-model.md §4).
 *
 * Every function returns a discriminated result — `{ ok: true }` or
 * `{ ok: false, code }` — and never contains French text: user-facing
 * messages live in `src/strings/fr.ts`, keeping business logic language-free
 * (AGENTS.md: repository in English, application UI in French).
 *
 * Validation is pure. The device-local "today" is always an explicit
 * parameter; nothing here reads the system clock (§4.5).
 */

/** A local calendar date `YYYY-MM-DD`, for example `2026-11-29` (§4.3). */
export type LocalDate = string;

/** Category kinds (§3). */
export type CategoryType = 'income' | 'expense';

/**
 * All error codes the validation layer can report. `src/strings/fr.ts` maps
 * each code to a French message, enforced at compile time.
 */
export const VALIDATION_ERROR_CODES = [
  'amount_not_positive',
  'amount_not_integer',
  'amount_not_finite',
  'amount_unsafe_integer',
  'amount_negative',
  'date_invalid',
  'date_in_future',
  'movement_before_wallet_opening',
  'wallet_not_found',
  'wallet_archived',
  'category_not_found',
  'category_archived',
  'category_kind_mismatch',
  'transfer_same_wallet',
] as const;

export type ValidationErrorCode = (typeof VALIDATION_ERROR_CODES)[number];

/**
 * Discriminated validation result: success carries no payload, failure
 * carries exactly one machine-readable code for the presentation layer to
 * translate into French.
 */
export type ValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: ValidationErrorCode };

/** Wallet facts validation needs: opening date and archive state (§3). */
export interface WalletRef {
  readonly id: string;
  readonly openingDate: LocalDate;
  readonly archivedAt?: Timestamp | null;
}

/** Category facts validation needs: kind and archive state (§3). */
export interface CategoryRef {
  readonly id: string;
  readonly type: CategoryType;
  readonly archivedAt?: Timestamp | null;
}

/** Existing wallets and categories, keyed by id (§4.8–§4.11). */
export interface ValidationWorld {
  readonly wallets: ReadonlyMap<string, WalletRef>;
  readonly categories: ReadonlyMap<string, CategoryRef>;
}

interface MovementInputBase {
  readonly amount: number;
  readonly date: LocalDate;
}

export interface IncomeMovementInput extends MovementInputBase {
  readonly type: 'income';
  readonly walletId: string;
  readonly categoryId: string;
}

export interface ExpenseMovementInput extends MovementInputBase {
  readonly type: 'expense';
  readonly walletId: string;
  readonly categoryId: string;
}

export interface TransferMovementInput extends MovementInputBase {
  readonly type: 'transfer';
  readonly sourceWalletId: string;
  readonly destinationWalletId: string;
  /** Transfers carry no category (§4.10); the type system rejects one. */
  readonly categoryId?: never;
}

export type MovementInput = IncomeMovementInput | ExpenseMovementInput | TransferMovementInput;

function valid(): ValidationResult {
  return { ok: true };
}

function invalid(code: ValidationErrorCode): ValidationResult {
  return { ok: false, code };
}

/** The stored `archived_at` is null (or absent) while the item is active. */
function isArchived(item: { readonly archivedAt?: Timestamp | null }): boolean {
  return item.archivedAt !== null && item.archivedAt !== undefined;
}

const LOCAL_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Strict `YYYY-MM-DD` Gregorian check done by hand (no `Date` object, so no
 * timezone or clock is involved): pattern first, then days-in-month with the
 * leap-year rule, which rejects impossible dates such as `2026-02-30`.
 */
function isRealLocalDate(date: string): boolean {
  if (!LOCAL_DATE_PATTERN.test(date)) {
    return false;
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = month === 2 && isLeapYear ? 29 : DAYS_IN_MONTH[month - 1];
  return day <= daysInMonth;
}

/**
 * Shared integer-FCFA gate for amounts (§4.1, §4.2, §8: no product-level cap
 * beyond `Number.isSafeInteger`). Reports exactly one code, in this order:
 * non-finite → fractional → unsafe integer.
 */
function validateIntegerFcfa(amount: number): ValidationResult {
  if (!Number.isFinite(amount)) {
    return invalid('amount_not_finite');
  }
  if (!Number.isInteger(amount)) {
    return invalid('amount_not_integer');
  }
  if (!Number.isSafeInteger(amount)) {
    return invalid('amount_unsafe_integer');
  }
  return valid();
}

/**
 * Validate a movement amount (§4.1): a positive integer FCFA value. Zero,
 * negatives, fractions, non-finite values, and integers beyond
 * `Number.MAX_SAFE_INTEGER` are each rejected with their own code.
 */
export function validateMovementAmount(amount: number): ValidationResult {
  const integer = validateIntegerFcfa(amount);
  if (!integer.ok) {
    return integer;
  }
  return amount > 0 ? valid() : invalid('amount_not_positive');
}

/**
 * Validate a wallet opening amount (§4.2): an integer greater than or equal
 * to zero. Zero is allowed; negative values are rejected (`amount_negative`).
 */
export function validateOpeningAmount(amount: number): ValidationResult {
  const integer = validateIntegerFcfa(amount);
  if (!integer.ok) {
    return integer;
  }
  return amount >= 0 ? valid() : invalid('amount_negative');
}

/**
 * Validate a local `YYYY-MM-DD` string as a real Gregorian date (§4.3).
 * Accepts arbitrary strings: malformed input and impossible calendar dates
 * (for example `2026-02-30`) both return `date_invalid`.
 */
export function validateLocalDate(date: string): ValidationResult {
  return isRealLocalDate(date) ? valid() : invalid('date_invalid');
}

/**
 * Reject dates after the injected device-local `today` (§4.3, §4.5).
 * `today` is an explicit parameter — this never reads the system clock.
 * Both arguments must be real local dates; validated `YYYY-MM-DD` strings
 * compare chronologically as plain strings.
 */
export function validateDateNotFuture(date: LocalDate, today: LocalDate): ValidationResult {
  const dateCheck = validateLocalDate(date);
  if (!dateCheck.ok) {
    return dateCheck;
  }
  const todayCheck = validateLocalDate(today);
  if (!todayCheck.ok) {
    return todayCheck;
  }
  return date > today ? invalid('date_in_future') : valid();
}

/**
 * Full movement validation (§4).
 *
 * Fails fast, at the first violated rule, in this order:
 * 1. amount: finite → integer → safe → positive;
 * 2. movement date: real Gregorian date, then not after `today`;
 * 3. relationships:
 *    - income/expense: wallet exists → wallet active → date on/after wallet
 *      opening date → category exists → category active → category kind;
 *    - transfer: wallet ids distinct → source exists → destination exists →
 *      source active → source opening date → destination active →
 *      destination opening date.
 *
 * For a transfer, source and destination are checked independently (§4.4):
 * the same call returns `movement_before_wallet_opening` for whichever wallet
 * the movement predates — never only for the later of the two. Archived
 * wallets and categories cannot receive new movements (§4.11).
 */
export function validateMovement(
  movement: MovementInput,
  world: ValidationWorld,
  today: LocalDate,
): ValidationResult {
  const amountCheck = validateMovementAmount(movement.amount);
  if (!amountCheck.ok) {
    return amountCheck;
  }
  const dateCheck = validateDateNotFuture(movement.date, today);
  if (!dateCheck.ok) {
    return dateCheck;
  }
  if (movement.type === 'transfer') {
    return validateTransfer(movement, world);
  }
  return validateSingleWalletMovement(movement, world);
}

/** Income/expense: one wallet and one kind-matching category (§4.8, §4.9). */
function validateSingleWalletMovement(
  movement: IncomeMovementInput | ExpenseMovementInput,
  world: ValidationWorld,
): ValidationResult {
  const wallet = world.wallets.get(movement.walletId);
  if (!wallet) {
    return invalid('wallet_not_found');
  }
  const walletCheck = checkWallet(wallet, movement.date);
  if (!walletCheck.ok) {
    return walletCheck;
  }
  const category = world.categories.get(movement.categoryId);
  if (!category) {
    return invalid('category_not_found');
  }
  if (isArchived(category)) {
    return invalid('category_archived');
  }
  if (category.type !== movement.type) {
    return invalid('category_kind_mismatch');
  }
  return valid();
}

/** Transfer: two distinct existing wallets, both opening dates checked (§4.10, §4.4). */
function validateTransfer(
  movement: TransferMovementInput,
  world: ValidationWorld,
): ValidationResult {
  if (movement.sourceWalletId === movement.destinationWalletId) {
    return invalid('transfer_same_wallet');
  }
  const source = world.wallets.get(movement.sourceWalletId);
  if (!source) {
    return invalid('wallet_not_found');
  }
  const destination = world.wallets.get(movement.destinationWalletId);
  if (!destination) {
    return invalid('wallet_not_found');
  }
  // §4.4: each wallet is checked independently, source first, so a transfer
  // failing on the source is reported even when the destination would pass.
  const sourceCheck = checkWallet(source, movement.date);
  if (!sourceCheck.ok) {
    return sourceCheck;
  }
  return checkWallet(destination, movement.date);
}

/** Archive state and opening-date rule for one affected wallet (§4.4, §4.11). */
function checkWallet(wallet: WalletRef, movementDate: LocalDate): ValidationResult {
  if (isArchived(wallet)) {
    return invalid('wallet_archived');
  }
  const openingCheck = validateLocalDate(wallet.openingDate);
  if (!openingCheck.ok) {
    return openingCheck;
  }
  return movementDate < wallet.openingDate ? invalid('movement_before_wallet_opening') : valid();
}
