/**
 * Pure, testable core behind `src/components/MovementForm.tsx` (issue #11).
 *
 * The component is only a view: all decisions — parsing the typed amount
 * into an integer FCFA value, applying defaults, trimming the note, and
 * validating through `validateMovement` — happen here so they can be unit
 * tested without rendering React Native.
 *
 * Like the rest of the domain layer this module is language-free and never
 * reads the system clock: `today` is always an explicit parameter and the
 * French messages come from `src/strings/fr.ts`.
 *
 * Transfers are deliberately out of scope for the entry form (issue #11).
 */
import { formatFcfa } from './format';
import type { Timestamp } from './time';
import {
  validateMovement,
  type CategoryRef,
  type CategoryType,
  type ExpenseMovementInput,
  type IncomeMovementInput,
  type LocalDate,
  type ValidationErrorCode,
  type ValidationWorld,
  type WalletRef,
} from './validation';

/** A selectable wallet: everything validation needs plus a display label. */
export interface WalletOption extends WalletRef {
  readonly label: string;
}

/** A selectable category: everything validation needs plus emoji and label. */
export interface CategoryOption extends CategoryRef {
  readonly emoji: string;
  readonly label: string;
}

/**
 * Editable state of the entry form, straight from the input fields.
 * `amountText` stays a string because the keypad yields text; it is parsed
 * to an integer FCFA value only at submit time.
 */
export interface MovementDraft {
  readonly amountText: string;
  readonly walletId: string;
  readonly categoryId: string;
  readonly date: LocalDate;
  readonly note: string;
}

/** A validated income/expense payload plus the trimmed note. */
export interface DraftMovementPayload {
  readonly movement: IncomeMovementInput | ExpenseMovementInput;
  readonly note: string;
}

/** Draft submission result: either a payload or one machine-readable code. */
export type MovementDraftResult =
  | { readonly ok: true; readonly payload: DraftMovementPayload }
  | { readonly ok: false; readonly code: ValidationErrorCode };

/** Digits the numeric keypad is allowed to produce in `amountText`. */
const DIGITS_PATTERN = /^-?\d+(?:\.\d+)?$/;

/**
 * Parse keypad text into a number.
 *
 * - `''` (nothing typed yet) → `0`, so the usual empty-amount error is
 *   `amount_not_positive`;
 * - whitespace, including the U+00A0 group separator, is stripped;
 * - anything that is not a plain number (`'abc'`, `'12,5'`, `'12.'`) →
 *   `NaN`, which `validateMovement` reports as `amount_not_finite`;
 * - `'12.5'` → `12.5`, reported as `amount_not_integer`;
 * - `'9007199254740991'` → `Number.MAX_SAFE_INTEGER`, valid if positive;
 *   larger integers parse to unsafe values → `amount_unsafe_integer`.
 */
export function parseFcfaAmount(text: string): number {
  const compact = text.replace(/[\s\u00A0]+/g, '');
  if (compact === '') {
    return 0;
  }
  if (!DIGITS_PATTERN.test(compact)) {
    return Number.NaN;
  }
  return Number(compact);
}

/**
 * Live display text for the amount field: `10 000 F` while typing.
 * Unparseable text renders as an empty string (the placeholder shows).
 */
export function formatAmountText(text: string): string {
  const amount = parseFcfaAmount(text);
  return Number.isNaN(amount) ? '' : formatFcfa(amount);
}

/** A fresh draft whose date defaults to the caller-provided `today`. */
export function createMovementDraft(today: LocalDate): MovementDraft {
  return { amountText: '', walletId: '', categoryId: '', date: today, note: '' };
}

/** Wallets that can still receive movements: archived ones are hidden (§4.11). */
export function selectableWallets(wallets: readonly WalletOption[]): readonly WalletOption[] {
  return wallets.filter((wallet) => !isArchived(wallet));
}

/**
 * Categories shown for one movement kind: only the matching `type`, and
 * never archived ones. The form is parameterized by `kind`, so a single
 * component renders both income and expense chips.
 */
export function categoriesForKind(
  categories: readonly CategoryOption[],
  kind: CategoryType,
): readonly CategoryOption[] {
  return categories.filter((category) => category.type === kind && !isArchived(category));
}

/** Index the option lists by id for `validateMovement` (§4.8–§4.11). */
export function buildValidationWorld(
  wallets: readonly WalletOption[],
  categories: readonly CategoryOption[],
): ValidationWorld {
  return {
    wallets: new Map(wallets.map((wallet): [string, WalletRef] => [wallet.id, wallet])),
    categories: new Map(categories.map((category): [string, CategoryRef] => [category.id, category])),
  };
}

/**
 * Turn draft state into a validated income/expense payload.
 *
 * Defaults and normalisation applied here:
 * - an empty date falls back to the injected `today` (the component never
 *   calls `new Date()` — `today` comes from the caller);
 * - the note is trimmed and empty notes are allowed;
 * - an empty amount parses to `0`, which validation rejects as
 *   `amount_not_positive`.
 *
 * Everything else is delegated to `validateMovement`, so every failure
 * path returns exactly the same `ValidationErrorCode` the domain defines
 * (including `date_in_future` against the injected `today`).
 */
export function submitMovementDraft(
  kind: CategoryType,
  draft: MovementDraft,
  world: ValidationWorld,
  today: LocalDate,
): MovementDraftResult {
  const date = draft.date.trim();
  const movement: IncomeMovementInput | ExpenseMovementInput =
    kind === 'income'
      ? {
          type: 'income',
          amount: parseFcfaAmount(draft.amountText),
          date: date === '' ? today : date,
          walletId: draft.walletId.trim(),
          categoryId: draft.categoryId.trim(),
        }
      : {
          type: 'expense',
          amount: parseFcfaAmount(draft.amountText),
          date: date === '' ? today : date,
          walletId: draft.walletId.trim(),
          categoryId: draft.categoryId.trim(),
        };
  const validation = validateMovement(movement, world, today);
  if (!validation.ok) {
    return { ok: false, code: validation.code };
  }
  return { ok: true, payload: { movement, note: draft.note.trim() } };
}

/** The stored `archived_at` is null (or absent) while the item is active. */
function isArchived(item: { readonly archivedAt?: Timestamp | null }): boolean {
  return item.archivedAt !== null && item.archivedAt !== undefined;
}
