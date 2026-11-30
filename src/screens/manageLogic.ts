import { CategoryInUseError, type NewCategory } from '../db/repositories/categories';
import { WalletInUseError, type NewWallet } from '../db/repositories/wallets';
import { formatFcfa } from '../domain/format';
import type { CategoryType, LocalDate } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import {
  buildWalletInput,
  firstRunMessage,
  parseOpeningAmount,
  validateDraftDate,
  type FirstRunIssueCode,
  type WalletDraft,
} from './firstRunLogic';

/**
 * Pure logic behind the wallet/category management sheet flow (issue #12):
 * draft validation for the creation and edit sheets, the exactly-one-emoji
 * rule, the archive balance-warning predicate, and the machine-readable →
 * French message mapping. No React, no SQL, no system clock — the opening
 * date and the balance are always explicit inputs, mirroring
 * `firstRunLogic.ts`. The screens render, this module decides.
 */

/**
 * Problems the management sheets can report. The three sheet-specific codes
 * live in `frenchStrings.manage`; every other code is a `firstRun` text code
 * or a domain `ValidationErrorCode` reused as-is (the amount and date parsers
 * are the first-run ones, so their messages are reused too).
 */
export type ManageIssueCode = 'nameEmpty' | 'emojiEmpty' | 'emojiNotSingle' | FirstRunIssueCode;

/** Editable fields of the wallet creation sheet. */
export interface WalletSheetDraft {
  readonly name: string;
  readonly emoji: string;
  readonly amountText: string;
  /** Raw `YYYY-MM-DD` opening date, defaulted to today by the sheet. */
  readonly openingDateText: string;
}

/** Editable fields of the category creation sheet. */
export interface CategorySheetDraft {
  readonly type: CategoryType;
  readonly name: string;
  readonly emoji: string;
}

/** One field of the rename / emoji edit sheet. */
export type EditField = 'name' | 'emoji';

/** The wallet draft, seen through the shape the first-run parsers expect. */
function asWalletDraft(draft: WalletSheetDraft): WalletDraft {
  return { key: 'wallet-sheet', ...draft };
}

/**
 * French message for any management-sheet problem code: the three sheet
 * codes come from `frenchStrings.manage`, everything else falls through to
 * `firstRunMessage`, which already covers `firstRun` and `validationErrors`.
 */
export function manageMessage(code: ManageIssueCode): string {
  if (code === 'nameEmpty') {
    return frenchStrings.manage.nameEmpty;
  }
  if (code === 'emojiEmpty') {
    return frenchStrings.manage.emojiEmpty;
  }
  if (code === 'emojiNotSingle') {
    return frenchStrings.manage.emojiNotSingle;
  }
  return firstRunMessage(code);
}

/* ------------------------------------------------------------------ *
 * Exactly-one-emoji rule (issue #12: "a name and exactly one emoji") *
 * ------------------------------------------------------------------ */

const ZWJ = 0x200d;
const VARIATION_SELECTORS = [0xfe0e, 0xfe0f];
const KEYCAP = 0x20e3;

/** Unicode `Emoji_Presentation`-style bases, by the ranges apps accept as an emblem. */
function isEmojiBase(cp: number): boolean {
  if (cp >= 0x1f000 && cp <= 0x1faff) {
    return true; // emoticons, transport, supplemental symbols, regional indicators
  }
  if (cp >= 0x2600 && cp <= 0x27bf) {
    return true; // miscellaneous symbols and dingbats
  }
  if (cp >= 0x2b00 && cp <= 0x2bff) {
    return true; // miscellaneous symbols and arrows (⭐, ⬛, ⭕ …)
  }
  return [
    0x00a9, 0x00ae, // © ®
    0x203c, 0x2049, 0x2122, 0x2139, // ‼ ⁉ ™ ℹ
    0x2194, 0x2195, 0x2196, 0x2197, 0x2198, 0x2199, // ↔ ↕ ↖ … ↙
    0x21a9, 0x21aa, // ↩ ↪
    0x231a, 0x231b, 0x2328, // ⌚ ⌛ ⌨
    0x23cf, 0x23e9, 0x23ea, 0x23eb, 0x23ec, 0x23ed, 0x23ee, 0x23ef, 0x23f0, 0x23f1, 0x23f2, 0x23f3,
    0x23f8, 0x23f9, 0x23fa, // media control keys
    0x24c2, // Ⓜ
    0x25aa, 0x25ab, 0x25b6, 0x25c0, 0x25fb, 0x25fc, 0x25fd, 0x25fe,
    0x2934, 0x2935, // ⤴ ⤵
    0x3030, 0x303d, 0x3297, 0x3299, // 〰 〽 ㊗ ㊙
  ].includes(cp);
}

function isRegionalIndicator(cp: number): boolean {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

function isSkinTone(cp: number): boolean {
  return cp >= 0x1f3fb && cp <= 0x1f3ff;
}

function isVariationSelector(cp: number): boolean {
  return VARIATION_SELECTORS.includes(cp);
}

/** `0`–`9`, `#` and `*` are emoji only inside a keycap sequence (`5️⃣`). */
function isKeycapBase(cp: number): boolean {
  return cp === 0x23 || cp === 0x2a || (cp >= 0x30 && cp <= 0x39);
}

/** End index after a keycap sequence starting at `start`, or `undefined` when there is none. */
function keycapEnd(points: readonly number[], start: number): number | undefined {
  let index = start + 1;
  if (index < points.length && isVariationSelector(points[index])) {
    index += 1;
  }
  return index < points.length && points[index] === KEYCAP ? index + 1 : undefined;
}

/** End index of the emoji cluster whose base sits at `start`. */
function clusterEnd(points: readonly number[], start: number): number {
  let index = start + 1;
  if (isRegionalIndicator(points[start]) && index < points.length && isRegionalIndicator(points[index])) {
    index += 1; // two regional indicators form one flag (🇫🇷)
  }
  while (index < points.length) {
    const cp = points[index];
    if (isVariationSelector(cp) || cp === KEYCAP || isSkinTone(cp)) {
      index += 1;
      continue;
    }
    if (cp === ZWJ && index + 1 < points.length && isEmojiBase(points[index + 1])) {
      index += 2; // ZWJ joins the next base into the same cluster (👩‍💻)
      continue;
    }
    break;
  }
  return index;
}

/**
 * Whether `text` trims to exactly one emoji and nothing else (issue #12):
 * one cluster — a lone emoji, optionally with a variation selector, a skin
 * tone, a ZWJ sequence, a flag pair or a keycap — with no surrounding or
 * interleaved text. The check is a documented range heuristic, not the full
 * Unicode `Emoji` property: it is presentation validation for a user-typed
 * emblem field, and every rejected input fails safe (no emoji, several
 * emojis, or stray characters all return `false`).
 */
export function isExactlyOneEmoji(text: string): boolean {
  const points = Array.from(text.trim(), (character) => character.codePointAt(0) ?? -1);
  let clusters = 0;
  let foreign = false;
  let index = 0;
  while (index < points.length) {
    const cp = points[index];
    if (isEmojiBase(cp)) {
      clusters += 1;
      index = clusterEnd(points, index);
      continue;
    }
    const keycapEndIndex = isKeycapBase(cp) ? keycapEnd(points, index) : undefined;
    if (keycapEndIndex !== undefined) {
      clusters += 1;
      index = keycapEndIndex;
      continue;
    }
    foreign = true;
    index += 1;
  }
  return clusters === 1 && !foreign;
}

/* ------------------------------------- *
 * Sheet draft validation and builders  *
 * ------------------------------------- */

/**
 * First problem in a wallet creation sheet draft, or `undefined` when the
 * draft is valid: name and exactly one emoji, then the reused first-run
 * parsers — `parseOpeningAmount` (grouped input such as `'10 000'` included)
 * and `validateDraftDate` (today default, past ok, future rejected).
 */
export function validateWalletSheetDraft(
  draft: WalletSheetDraft,
  today: LocalDate,
): ManageIssueCode | undefined {
  if (draft.name.trim() === '') {
    return 'nameEmpty';
  }
  if (draft.emoji.trim() === '') {
    return 'emojiEmpty';
  }
  if (!isExactlyOneEmoji(draft.emoji)) {
    return 'emojiNotSingle';
  }
  const amount = parseOpeningAmount(draft.amountText);
  if (!amount.ok) {
    return amount.code;
  }
  return validateDraftDate(asWalletDraft(draft), today);
}

/**
 * Repository input for a wallet creation sheet draft, names and values
 * trimmed — `undefined` when the draft is invalid, so an invalid draft can
 * never reach the database. The validation itself is the shared
 * {@link validateWalletSheetDraft}, then the first-run `buildWalletInput`
 * does the same trimming for the repository shape.
 */
export function buildWalletSheetInput(
  draft: WalletSheetDraft,
  today: LocalDate,
): NewWallet | undefined {
  if (validateWalletSheetDraft(draft, today) !== undefined) {
    return undefined;
  }
  return buildWalletInput(asWalletDraft(draft), today);
}

/**
 * First problem in a category creation sheet draft, or `undefined` when it
 * is valid. The type comes from the sheet's income/expense choice, so only
 * the name and the exactly-one-emoji rule are checked here.
 */
export function validateCategorySheetDraft(draft: CategorySheetDraft): ManageIssueCode | undefined {
  if (draft.name.trim() === '') {
    return 'nameEmpty';
  }
  if (draft.emoji.trim() === '') {
    return 'emojiEmpty';
  }
  if (!isExactlyOneEmoji(draft.emoji)) {
    return 'emojiNotSingle';
  }
  return undefined;
}

/** Repository input for a category draft — `undefined` when invalid. */
export function buildCategorySheetInput(draft: CategorySheetDraft): NewCategory | undefined {
  if (validateCategorySheetDraft(draft) !== undefined) {
    return undefined;
  }
  return { type: draft.type, name: draft.name.trim(), emoji: draft.emoji.trim() };
}

/**
 * First problem in the rename / emoji edit sheet, or `undefined` when the
 * single field is valid. Names need any non-blank text; the emoji field
 * needs exactly one emoji.
 */
export function validateEditValue(field: EditField, value: string): ManageIssueCode | undefined {
  if (field === 'name') {
    return value.trim() === '' ? 'nameEmpty' : undefined;
  }
  if (value.trim() === '') {
    return 'emojiEmpty';
  }
  return isExactlyOneEmoji(value) ? undefined : 'emojiNotSingle';
}

/** Trimmed edit value for the repository — `undefined` when invalid. */
export function buildEditValue(field: EditField, value: string): string | undefined {
  if (validateEditValue(field, value) !== undefined) {
    return undefined;
  }
  return value.trim();
}

/* -------------------------------- *
 * Archive and deletion rules (§4) *
 * -------------------------------- */

/**
 * Whether archiving a wallet must warn first (§4.15): the computed balance
 * is non-zero — positive or negative. A zero balance archives silently, and
 * the warning never changes the balance itself (§4.11, §4.21).
 */
export function needsArchiveWarning(balance: number): boolean {
  return balance !== 0;
}

/**
 * French confirmation text for archiving a wallet with a non-zero balance:
 * the `{amount}` placeholder is replaced with the balance formatted by
 * `formatFcfa`, e.g. `Son solde est de 10 000 F. …`.
 */
export function archiveWalletWarning(balance: number): string {
  return frenchStrings.manage.archiveWalletWarning.replace('{amount}', formatFcfa(balance));
}

/**
 * French refusal for a repository deletion error, or `null` when the error
 * is not a used-item refusal (§4.12): the screen shows this text when
 * `deleteWallet` / `deleteCategory` throws because movements reference the
 * item, and a generic message for anything else.
 */
export function deletionRefusalMessage(error: unknown): string | null {
  if (error instanceof WalletInUseError) {
    return frenchStrings.manage.walletDeleteRefused;
  }
  if (error instanceof CategoryInUseError) {
    return frenchStrings.manage.categoryDeleteRefused;
  }
  return null;
}
