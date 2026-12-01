/**
 * Edit core behind `src/components/sheets/MovementEditSheet.tsx` (issue #14).
 *
 * Editing reuses the creation rules: amount parsing comes from
 * `movementDraft.ts` and validation is `validateMovement` itself, so the
 * amount rules, the injected-`today` future check and both opening dates of
 * a transfer (§4.4) behave exactly as they do on creation. Two edit-specific
 * rules live here:
 *
 * - The payload carries no `type` field. The stored row's type is the only
 *   authority (`movementInputFromEdit` refuses a payload shaped for another
 *   type), so an edit can never turn an income into an expense or a
 *   transfer (issue #14).
 * - Archived wallets and categories keep the movements already pointing at
 *   them (§4.11): `buildEditWorld` clears the archive flag only for the
 *   slots whose reference the edit leaves unchanged, then hands the world to
 *   `validateMovement` — an unchanged archived reference passes, a newly
 *   selected archived one fails with `wallet_archived`/`category_archived`.
 *
 * Language-free and clock-free like the rest of the domain: `today` is an
 * explicit parameter and French text lives in `src/strings/fr.ts`.
 */
import { parseFcfaAmount, type CategoryOption, type WalletOption } from './movementDraft';
import type { Timestamp } from './time';
import {
  validateMovement,
  type CategoryRef,
  type LocalDate,
  type MovementInput,
  type ValidationErrorCode,
  type ValidationWorld,
  type WalletRef,
} from './validation';

/** The stored type of the movement being edited; immutable on edit (§4). */
export type StoredMovementType = 'income' | 'expense' | 'transfer';

/**
 * Everything an edit session knows about the stored movement: the fields
 * `listMovements` returns minus the read-only stamps. `MovementListRow`
 * (issue #13) is structurally assignable, so the screen passes rows as-is.
 */
export interface EditableMovement {
  readonly type: StoredMovementType;
  readonly amount: number;
  readonly date: LocalDate;
  readonly note: string | null;
  readonly walletId: string | null;
  readonly categoryId: string | null;
  readonly sourceWalletId: string | null;
  readonly destinationWalletId: string | null;
}

/**
 * A validated income/expense edit. Deliberately carries no `type`: the
 * repository takes the type from the stored row, never from the payload.
 */
export interface SingleWalletMovementEdit {
  readonly amount: number;
  readonly date: LocalDate;
  readonly note: string;
  readonly walletId: string;
  readonly categoryId: string;
}

/** A validated transfer edit; also carries no `type` field. */
export interface TransferMovementEdit {
  readonly amount: number;
  readonly date: LocalDate;
  readonly note: string;
  readonly sourceWalletId: string;
  readonly destinationWalletId: string;
}

/** Which payload shape an edit has: keyed by fields, never by `type`. */
export type MovementEdit = SingleWalletMovementEdit | TransferMovementEdit;

/** Editable state of the sheet, straight from the input fields. */
export interface MovementEditDraft {
  readonly amountText: string;
  readonly date: LocalDate;
  readonly note: string;
  readonly walletId: string;
  readonly categoryId: string;
  readonly sourceWalletId: string;
  readonly destinationWalletId: string;
}

/** Sheet submission result: either a payload or one machine-readable code. */
export type MovementEditResult =
  | { readonly ok: true; readonly edit: MovementEdit }
  | { readonly ok: false; readonly code: ValidationErrorCode };

/** A wallet as the sheet receives it: validation facts plus display fields. */
export interface EditableWallet extends WalletRef {
  readonly name: string;
  readonly emoji: string;
}

/** A category as the sheet receives it: validation facts plus display fields. */
export interface EditableCategory extends CategoryRef {
  readonly name: string;
  readonly emoji: string;
}

/** The shape both picker lists share for the archived-kept notice. */
export interface EditableRefItem {
  readonly id: string;
  readonly name: string;
  readonly archivedAt?: Timestamp | null;
}

/**
 * Prefill every draft field from the stored row; ids that do not apply to
 * the row's type become `''` so the draft stays a flat, plain shape.
 */
export function editDraftFromRow(row: EditableMovement): MovementEditDraft {
  return {
    amountText: String(row.amount),
    date: row.date,
    note: row.note ?? '',
    walletId: row.walletId ?? '',
    categoryId: row.categoryId ?? '',
    sourceWalletId: row.sourceWalletId ?? '',
    destinationWalletId: row.destinationWalletId ?? '',
  };
}

/**
 * Build the `MovementInput` to validate and write for a stored row of type
 * `type`. The type is an argument, never a payload field: a payload shaped
 * for another type (transfer fields on an income row, or the reverse)
 * throws instead of being coerced, which is how the update API makes the
 * movement type immutable. Any `type` property smuggled onto the payload
 * object is ignored — only this argument decides.
 *
 * @throws when the payload shape does not match `type`.
 */
export function movementInputFromEdit(type: StoredMovementType, edit: MovementEdit): MovementInput {
  if (type === 'transfer') {
    if (!('sourceWalletId' in edit)) {
      throw new Error(
        'movement edit: a transfer edit requires source and destination wallet ids',
      );
    }
    return {
      type: 'transfer',
      amount: edit.amount,
      date: edit.date,
      sourceWalletId: edit.sourceWalletId,
      destinationWalletId: edit.destinationWalletId,
    };
  }
  if ('sourceWalletId' in edit) {
    throw new Error('movement edit: only a transfer edit carries source and destination wallet ids');
  }
  if (type === 'income') {
    return {
      type: 'income',
      amount: edit.amount,
      date: edit.date,
      walletId: edit.walletId,
      categoryId: edit.categoryId,
    };
  }
  return {
    type: 'expense',
    amount: edit.amount,
    date: edit.date,
    walletId: edit.walletId,
    categoryId: edit.categoryId,
  };
}

/**
 * Validation world for one edit (§4.11): every wallet and category keyed by
 * id, with the archive flag cleared only where the edit keeps the stored
 * reference — the income/expense wallet and category slots, and the
 * transfer source and destination slots each checked on their own.
 * `validateMovement` then accepts the archived items history already uses
 * and rejects any archived item the edit would newly select.
 */
export function buildEditWorld(
  wallets: readonly WalletRef[],
  categories: readonly CategoryRef[],
  stored: EditableMovement,
  movement: MovementInput,
): ValidationWorld {
  const keptWalletIds = keptWalletRefs(stored, movement);
  const keptCategoryIds = keptCategoryRefs(stored, movement);
  const walletMap = new Map<string, WalletRef>();
  for (const wallet of wallets) {
    walletMap.set(
      wallet.id,
      keptWalletIds.has(wallet.id) ? { ...wallet, archivedAt: null } : wallet,
    );
  }
  const categoryMap = new Map<string, CategoryRef>();
  for (const category of categories) {
    categoryMap.set(
      category.id,
      keptCategoryIds.has(category.id) ? { ...category, archivedAt: null } : category,
    );
  }
  return { wallets: walletMap, categories: categoryMap };
}

/** Wallet-reference slots the edit leaves unchanged, per movement type. */
function keptWalletRefs(stored: EditableMovement, movement: MovementInput): ReadonlySet<string> {
  const kept = new Set<string>();
  if (movement.type === 'transfer') {
    if (stored.sourceWalletId !== null && stored.sourceWalletId === movement.sourceWalletId) {
      kept.add(movement.sourceWalletId);
    }
    if (
      stored.destinationWalletId !== null &&
      stored.destinationWalletId === movement.destinationWalletId
    ) {
      kept.add(movement.destinationWalletId);
    }
    return kept;
  }
  if (stored.walletId !== null && stored.walletId === movement.walletId) {
    kept.add(movement.walletId);
  }
  return kept;
}

/** Category-reference slot the edit leaves unchanged (transfers have none). */
function keptCategoryRefs(stored: EditableMovement, movement: MovementInput): ReadonlySet<string> {
  if (
    movement.type !== 'transfer' &&
    stored.categoryId !== null &&
    stored.categoryId === movement.categoryId
  ) {
    return new Set([movement.categoryId]);
  }
  return new Set();
}

/**
 * Turn the sheet draft into a validated edit payload.
 *
 * Reuses the creation path end to end: `parseFcfaAmount` for the keypad
 * text, the injected `today` as the empty-date fallback, a trimmed note,
 * then `validateMovement` against the edit world — so every failure
 * returns the same `ValidationErrorCode` creation reports (including
 * `movement_before_wallet_opening` for either wallet of a transfer). The
 * payload never carries `type`; it is built from `row.type`, the stored
 * movement.
 */
export function submitMovementEdit(
  row: EditableMovement,
  draft: MovementEditDraft,
  wallets: readonly WalletRef[],
  categories: readonly CategoryRef[],
  today: LocalDate,
): MovementEditResult {
  const amount = parseFcfaAmount(draft.amountText);
  const trimmedDate = draft.date.trim();
  const date = trimmedDate === '' ? today : trimmedDate;
  const note = draft.note.trim();

  let input: MovementInput;
  if (row.type === 'transfer') {
    input = {
      type: 'transfer',
      amount,
      date,
      sourceWalletId: draft.sourceWalletId.trim(),
      destinationWalletId: draft.destinationWalletId.trim(),
    };
  } else if (row.type === 'income') {
    input = {
      type: 'income',
      amount,
      date,
      walletId: draft.walletId.trim(),
      categoryId: draft.categoryId.trim(),
    };
  } else {
    input = {
      type: 'expense',
      amount,
      date,
      walletId: draft.walletId.trim(),
      categoryId: draft.categoryId.trim(),
    };
  }

  const world = buildEditWorld(wallets, categories, row, input);
  const validation = validateMovement(input, world, today);
  if (!validation.ok) {
    return { ok: false, code: validation.code };
  }

  let edit: MovementEdit;
  if (input.type === 'transfer') {
    edit = {
      amount,
      date,
      note,
      sourceWalletId: input.sourceWalletId,
      destinationWalletId: input.destinationWalletId,
    };
  } else {
    edit = { amount, date, note, walletId: input.walletId, categoryId: input.categoryId };
  }
  return { ok: true, edit };
}

/**
 * Display name of an archived item a non-changing edit keeps (§4.11), or
 * `null` when `id` is empty, unknown, or active — the sheet turns the name
 * into its French notice; the domain never holds text.
 */
export function keptArchivedRef(items: readonly EditableRefItem[], id: string): string | null {
  if (id === '') {
    return null;
  }
  const item = items.find((candidate) => candidate.id === id);
  if (item === undefined || item.archivedAt === null || item.archivedAt === undefined) {
    return null;
  }
  return item.name;
}

/** Wallets as selectable options: validation facts plus one display label. */
export function walletOptions(wallets: readonly EditableWallet[]): readonly WalletOption[] {
  return wallets.map((wallet) => ({
    id: wallet.id,
    openingDate: wallet.openingDate,
    archivedAt: wallet.archivedAt,
    label: `${wallet.emoji} ${wallet.name}`,
  }));
}

/** Categories as selectable options: validation facts, emoji and one label. */
export function categoryOptions(categories: readonly EditableCategory[]): readonly CategoryOption[] {
  return categories.map((category) => ({
    id: category.id,
    type: category.type,
    archivedAt: category.archivedAt,
    emoji: category.emoji,
    label: `${category.emoji} ${category.name}`,
  }));
}
