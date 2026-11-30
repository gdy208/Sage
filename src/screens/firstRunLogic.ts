import type { NewWallet } from '../db/repositories/wallets';
import { frenchStrings } from '../strings/fr';
import {
  VALIDATION_ERROR_CODES,
  validateLocalDate,
  validateOpeningAmount,
  type LocalDate,
  type ValidationErrorCode,
} from '../domain/validation';

/**
 * Pure logic behind the first-run screen (issue #10): draft rows, integer
 * FCFA amount parsing, and the machine-readable codes the screen turns into
 * French messages through {@link firstRunMessage}. No React, no SQL, no
 * system clock — the opening date is always an explicit parameter.
 */

/**
 * First-run problems with their own message inside `frenchStrings.firstRun`.
 * Indexing that object with this union forces a French string per state at
 * compile time.
 */
export type FirstRunTextCode =
  | 'emptyName'
  | 'emptyEmoji'
  | 'emptyAmount'
  | 'noWallets'
  | 'saveError';

/**
 * Every problem the first-run flow can report: a screen-specific text code,
 * or a domain validation code translated by `frenchStrings.validationErrors`.
 */
export type FirstRunIssueCode = FirstRunTextCode | ValidationErrorCode;

/** One editable wallet row. `key` is a stable identifier for React lists. */
export interface WalletDraft {
  readonly key: string;
  readonly name: string;
  readonly emoji: string;
  readonly amountText: string;
}

/** A problem attached to one draft row. */
export interface DraftIssue {
  readonly key: string;
  readonly code: FirstRunIssueCode;
}

/** Result of parsing a raw amount input as integer FCFA. */
export type ParsedAmount =
  | { readonly ok: true; readonly amount: number }
  | { readonly ok: false; readonly code: FirstRunIssueCode };

/**
 * Parse a raw amount field into integer FCFA (§4.1, §4.2): empty input has
 * its own code, everything else goes through `validateOpeningAmount`, which
 * reports non-finite, fractional, unsafe and negative values in that order.
 */
export function parseOpeningAmount(text: string): ParsedAmount {
  const trimmed = text.trim();
  if (trimmed === '') {
    return { ok: false, code: 'emptyAmount' };
  }
  const validity = validateOpeningAmount(Number(trimmed));
  return validity.ok ? { ok: true, amount: Number(trimmed) } : { ok: false, code: validity.code };
}

/** First problem in one draft row, or `undefined` when the row is valid. */
export function validateDraft(draft: WalletDraft): FirstRunIssueCode | undefined {
  if (draft.name.trim() === '') {
    return 'emptyName';
  }
  if (draft.emoji.trim() === '') {
    return 'emptyEmoji';
  }
  const amount = parseOpeningAmount(draft.amountText);
  return amount.ok ? undefined : amount.code;
}

/** Every invalid row, keyed by draft, so the screen can show them inline. */
export function validateDrafts(drafts: readonly WalletDraft[]): readonly DraftIssue[] {
  const issues: DraftIssue[] = [];
  for (const draft of drafts) {
    const code = validateDraft(draft);
    if (code !== undefined) {
      issues.push({ key: draft.key, code });
    }
  }
  return issues;
}

/**
 * Repository input for one draft, with names and emoji trimmed — `undefined`
 * when the row is invalid or `today` is not a real local date, so an invalid
 * draft can never reach the database.
 */
export function buildWalletInput(draft: WalletDraft, today: LocalDate): NewWallet | undefined {
  if (validateDraft(draft) !== undefined || !validateLocalDate(today).ok) {
    return undefined;
  }
  const parsed = parseOpeningAmount(draft.amountText);
  if (!parsed.ok) {
    return undefined;
  }
  return {
    name: draft.name.trim(),
    emoji: draft.emoji.trim(),
    openingAmount: parsed.amount,
    openingDate: today,
  };
}

function isValidationErrorCode(code: FirstRunIssueCode): code is ValidationErrorCode {
  return (VALIDATION_ERROR_CODES as readonly string[]).includes(code);
}

/** French message for any first-run problem code, whichever layer owns it. */
export function firstRunMessage(code: FirstRunIssueCode): string {
  return isValidationErrorCode(code) ? frenchStrings.validationErrors[code] : frenchStrings.firstRun[code];
}

/**
 * Device-local `YYYY-MM-DD` for one instant. The presentation layer may read
 * the clock (unlike the domain); local getters keep the calendar day from
 * shifting through a UTC conversion.
 */
export function toLocalDate(date: Date): LocalDate {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
