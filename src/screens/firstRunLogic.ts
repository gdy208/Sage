import type { NewWallet } from '../db/repositories/wallets';
import { frenchStrings } from '../strings/fr';
import type { Wallet } from '../domain/balances';
import {
  VALIDATION_ERROR_CODES,
  validateDateNotFuture,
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
 * Wallet-name suggestions offered as chips (issue #36). `Espace` comes
 * first as the default suggestion; a chip only fills the name field of one
 * draft — free text stays possible and a wallet is never created from a
 * suggestion alone.
 */
export const NAME_SUGGESTIONS = ['Espace', 'Orange Money', 'Max it', 'Wave', 'Espèces'] as const;

/**
 * First-run problems with their own message inside `frenchStrings.firstRun`.
 * Indexing that object with this union forces a French string per state at
 * compile time.
 */
export type FirstRunTextCode =
  | 'emptyName'
  | 'emptyEmoji'
  | 'emptyAmount'
  | 'emptyDate'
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
  /** Raw `YYYY-MM-DD` opening date, defaulted to today by the screen. */
  readonly openingDateText: string;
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
 * Thousands-grouping separators accepted inside an amount field (issue #36):
 * a regular space, a no-break space (U+00A0) and a narrow no-break space
 * (U+202F) all mean the same thing, so `10 000` parses to 10000 whichever
 * keyboard produced it. `\\s` already covers those three characters; they are
 * listed explicitly so the accepted input stays documented.
 */
const AMOUNT_GROUP_SEPARATORS = /[\s\u00A0\u202F]+/g;

/**
 * Parse a raw amount field into integer FCFA (§4.1, §4.2): empty input has
 * its own code, grouping separators are removed (`'10 000'` → 10000), then
 * everything else goes through `validateOpeningAmount`, which reports
 * non-finite, fractional, unsafe and negative values in that order.
 */
export function parseOpeningAmount(text: string): ParsedAmount {
  const trimmed = text.trim();
  if (trimmed === '') {
    return { ok: false, code: 'emptyAmount' };
  }
  const value = Number(trimmed.replace(AMOUNT_GROUP_SEPARATORS, ''));
  const validity = validateOpeningAmount(value);
  return validity.ok ? { ok: true, amount: value } : { ok: false, code: validity.code };
}

/**
 * Opening date of one draft (issue #36): `YYYY-MM-DD`, empty input has its
 * own code, otherwise `validateDateNotFuture` against the injected `today`
 * — today and past dates pass, a future date is rejected.
 */
export function validateDraftDate(
  draft: WalletDraft,
  today: LocalDate,
): FirstRunIssueCode | undefined {
  const text = draft.openingDateText.trim();
  if (text === '') {
    return 'emptyDate';
  }
  const validity = validateDateNotFuture(text, today);
  return validity.ok ? undefined : validity.code;
}

/** First problem in one draft row, or `undefined` when the row is valid. */
export function validateDraft(draft: WalletDraft, today: LocalDate): FirstRunIssueCode | undefined {
  if (draft.name.trim() === '') {
    return 'emptyName';
  }
  if (draft.emoji.trim() === '') {
    return 'emptyEmoji';
  }
  const amount = parseOpeningAmount(draft.amountText);
  if (!amount.ok) {
    return amount.code;
  }
  return validateDraftDate(draft, today);
}

/** Every invalid row, keyed by draft, so the screen can show them inline. */
export function validateDrafts(
  drafts: readonly WalletDraft[],
  today: LocalDate,
): readonly DraftIssue[] {
  const issues: DraftIssue[] = [];
  for (const draft of drafts) {
    const code = validateDraft(draft, today);
    if (code !== undefined) {
      issues.push({ key: draft.key, code });
    }
  }
  return issues;
}

/**
 * Repository input for one draft, with names, emoji and the opening date
 * trimmed — `undefined` when the row is invalid, when the draft's opening
 * date is after `today`, or when `today` itself is not a real local date, so
 * an invalid draft can never reach the database.
 */
export function buildWalletInput(draft: WalletDraft, today: LocalDate): NewWallet | undefined {
  if (
    validateDraft(draft, today) !== undefined ||
    !validateLocalDate(today).ok ||
    !validateDateNotFuture(draft.openingDateText.trim(), today).ok
  ) {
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
    openingDate: draft.openingDateText.trim(),
  };
}

/**
 * Whether the first-run flow must appear (issue #36): only when the
 * database holds ZERO wallets, archived rows included. An archived wallet
 * is still an existing wallet, so a database containing only archived
 * wallets never triggers the flow again.
 */
export function isFirstRunRequired(wallets: readonly Wallet[]): boolean {
  return wallets.length === 0;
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
