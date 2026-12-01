import {
  categoriesForKind,
  selectableWallets,
} from '../src/domain/movementDraft';
import {
  buildEditWorld,
  categoryOptions,
  editDraftFromRow,
  keptArchivedRef,
  movementInputFromEdit,
  submitMovementEdit,
  walletOptions,
  type EditableCategory,
  type EditableMovement,
  type EditableWallet,
  type MovementEdit,
  type MovementEditDraft,
  type MovementEditResult,
} from '../src/domain/movementEdit';
import type { MovementInput, ValidationErrorCode } from '../src/domain/validation';

/** Injected device-local today: nothing here reads the system clock. */
const TODAY = '2026-11-30';

const WALLETS: readonly EditableWallet[] = [
  {
    id: 'w-active',
    name: 'Espèces',
    emoji: '💰',
    openingDate: '2026-11-01',
    archivedAt: null,
  },
  { id: 'w-late', name: 'Banque', emoji: '🏦', openingDate: '2026-11-25', archivedAt: null },
  {
    id: 'w-archived',
    name: 'Ancien portefeuille',
    emoji: '📦',
    openingDate: '2026-11-01',
    archivedAt: '2026-11-20T00:00:00.000Z',
  },
  {
    id: 'w-archived-b',
    name: 'Autre ancien portefeuille',
    emoji: '🗃️',
    openingDate: '2026-11-01',
    archivedAt: '2026-11-21T00:00:00.000Z',
  },
];

const CATEGORIES: readonly EditableCategory[] = [
  { id: 'c-salary', name: 'Salaire', emoji: '💼', type: 'income', archivedAt: null },
  { id: 'c-food', name: 'Alimentation', emoji: '🍎', type: 'expense', archivedAt: null },
  {
    id: 'c-old-income',
    name: 'Ancien revenu',
    emoji: '🗂️',
    type: 'income',
    archivedAt: '2026-11-20T00:00:00.000Z',
  },
];

/** A stored income movement on active references — the default edit subject. */
const STORED_INCOME: EditableMovement = {
  type: 'income',
  amount: 250000,
  date: '2026-11-10',
  note: 'Prime',
  walletId: 'w-active',
  categoryId: 'c-salary',
  sourceWalletId: null,
  destinationWalletId: null,
};

/** A stored transfer dated after both wallets' opening dates. */
const STORED_TRANSFER: EditableMovement = {
  type: 'transfer',
  amount: 10000,
  date: '2026-11-28',
  note: null,
  walletId: null,
  categoryId: null,
  sourceWalletId: 'w-active',
  destinationWalletId: 'w-late',
};

function incomeDraft(overrides: Partial<MovementEditDraft> = {}): MovementEditDraft {
  return {
    amountText: '250000',
    date: '2026-11-10',
    note: 'Prime',
    walletId: 'w-active',
    categoryId: 'c-salary',
    sourceWalletId: '',
    destinationWalletId: '',
    ...overrides,
  };
}

function transferDraft(overrides: Partial<MovementEditDraft> = {}): MovementEditDraft {
  return {
    amountText: '10000',
    date: '2026-11-28',
    note: '',
    walletId: '',
    categoryId: '',
    sourceWalletId: 'w-active',
    destinationWalletId: 'w-late',
    ...overrides,
  };
}

/** The machine-readable failure code of a submission, or `null` on success. */
function failureCode(result: MovementEditResult): ValidationErrorCode | null {
  return result.ok ? null : result.code;
}

describe('editDraftFromRow', () => {
  it('prefills every draft field from a stored income row', () => {
    expect(editDraftFromRow(STORED_INCOME)).toEqual({
      amountText: '250000',
      date: '2026-11-10',
      note: 'Prime',
      walletId: 'w-active',
      categoryId: 'c-salary',
      sourceWalletId: '',
      destinationWalletId: '',
    });
  });

  it('prefills transfer wallet ids and maps a null note to an empty string', () => {
    expect(editDraftFromRow(STORED_TRANSFER)).toEqual({
      amountText: '10000',
      date: '2026-11-28',
      note: '',
      walletId: '',
      categoryId: '',
      sourceWalletId: 'w-active',
      destinationWalletId: 'w-late',
    });
  });
});

describe('submitMovementEdit', () => {
  it('returns a validated payload that carries no type field and trims the note', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ note: '  Prime majorée  ' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('type' in result.edit).toBe(false);
      expect(result.edit).toEqual({
        amount: 250000,
        date: '2026-11-10',
        note: 'Prime majorée',
        walletId: 'w-active',
        categoryId: 'c-salary',
      });
    }
  });

  it('reuses the creation amount rules: empty text is not positive', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ amountText: '' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('amount_not_positive');
  });

  it('reuses the creation amount rules: a fractional value is not an integer', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ amountText: '12.5' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('amount_not_integer');
  });

  it('reuses the creation amount rules: unparseable text is not finite', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ amountText: 'abc' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('amount_not_finite');
  });

  it('rejects a future date against the injected today', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ date: '2026-12-01' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('date_in_future');
  });

  it('rejects an impossible calendar date', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ date: '2026-02-30' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('date_invalid');
  });

  it('falls back to the injected today when the date field is empty', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ date: '' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.edit.date).toBe(TODAY);
    }
  });

  it('rejects a date before the wallet opening date', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ date: '2026-10-31' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('movement_before_wallet_opening');
  });

  it('checks the SOURCE wallet opening date of a transfer (destination is fine)', () => {
    const result = submitMovementEdit(
      STORED_TRANSFER,
      transferDraft({
        sourceWalletId: 'w-late',
        destinationWalletId: 'w-active',
        date: '2026-11-20',
      }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('movement_before_wallet_opening');
  });

  it('checks the DESTINATION wallet opening date of a transfer (source is fine)', () => {
    const result = submitMovementEdit(
      STORED_TRANSFER,
      transferDraft({
        sourceWalletId: 'w-active',
        destinationWalletId: 'w-late',
        date: '2026-11-20',
      }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('movement_before_wallet_opening');
  });

  it('rejects a transfer whose wallets are the same', () => {
    const result = submitMovementEdit(
      STORED_TRANSFER,
      transferDraft({ sourceWalletId: 'w-active', destinationWalletId: 'w-active' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('transfer_same_wallet');
  });

  it('KEEPS an archived wallet the stored movement already references', () => {
    const stored: EditableMovement = { ...STORED_INCOME, walletId: 'w-archived' };
    const result = submitMovementEdit(
      stored,
      incomeDraft({ walletId: 'w-archived', amountText: '999000' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.edit).toMatchObject({ amount: 999000, walletId: 'w-archived' });
    }
  });

  it('KEEPS an archived category the stored movement already references', () => {
    const stored: EditableMovement = { ...STORED_INCOME, categoryId: 'c-old-income' };
    const result = submitMovementEdit(
      stored,
      incomeDraft({ categoryId: 'c-old-income', note: 'Note modifiée' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.edit).toMatchObject({ note: 'Note modifiée', categoryId: 'c-old-income' });
    }
  });

  it('REJECTS newly selecting an archived wallet', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ walletId: 'w-archived' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('wallet_archived');
  });

  it('REJECTS newly selecting an archived category', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ categoryId: 'c-old-income' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('category_archived');
  });

  it('KEEPS an archived source wallet of a stored transfer', () => {
    const stored: EditableMovement = { ...STORED_TRANSFER, sourceWalletId: 'w-archived' };
    const result = submitMovementEdit(
      stored,
      transferDraft({ sourceWalletId: 'w-archived' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.edit).toMatchObject({
        sourceWalletId: 'w-archived',
        destinationWalletId: 'w-late',
      });
    }
  });

  it('REJECTS newly selecting an archived destination wallet of a transfer', () => {
    const result = submitMovementEdit(
      STORED_TRANSFER,
      transferDraft({ destinationWalletId: 'w-archived-b' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('wallet_archived');
  });

  it('rejects a category whose kind does not match the stored type', () => {
    const result = submitMovementEdit(
      STORED_INCOME,
      incomeDraft({ categoryId: 'c-food' }),
      WALLETS,
      CATEGORIES,
      TODAY,
    );
    expect(failureCode(result)).toBe('category_kind_mismatch');
  });
});

describe('movementInputFromEdit', () => {
  const incomePayload: MovementEdit = {
    amount: 500,
    date: '2026-11-10',
    note: 'Note',
    walletId: 'w-active',
    categoryId: 'c-salary',
  };
  const transferPayload: MovementEdit = {
    amount: 500,
    date: '2026-11-28',
    note: '',
    sourceWalletId: 'w-active',
    destinationWalletId: 'w-late',
  };

  it('builds the input from the STORED type, ignoring a smuggled type field', () => {
    const smuggled = { ...incomePayload, type: 'expense' } as unknown as MovementEdit;
    const input = movementInputFromEdit('income', smuggled);
    expect(input).toEqual({
      type: 'income',
      amount: 500,
      date: '2026-11-10',
      walletId: 'w-active',
      categoryId: 'c-salary',
    });
  });

  it('refuses a transfer-shaped payload for a stored income movement', () => {
    expect(() => movementInputFromEdit('income', transferPayload)).toThrow(
      /only a transfer edit/,
    );
  });

  it('refuses an income-shaped payload for a stored transfer movement', () => {
    expect(() => movementInputFromEdit('transfer', incomePayload)).toThrow(
      /requires source and destination/,
    );
  });
});

describe('buildEditWorld', () => {
  it('clears the archive flag for kept slots and keeps it for newly selected ones', () => {
    const stored: EditableMovement = { ...STORED_INCOME, walletId: 'w-archived' };
    const movement: MovementInput = {
      type: 'income',
      amount: 250000,
      date: '2026-11-10',
      walletId: 'w-archived',
      categoryId: 'c-salary',
    };
    const kept = buildEditWorld(WALLETS, CATEGORIES, stored, movement);
    expect(kept.wallets.get('w-archived')?.archivedAt).toBeNull();

    const changed: MovementInput = { ...movement, walletId: 'w-archived-b' };
    const world = buildEditWorld(WALLETS, CATEGORIES, stored, changed);
    expect(world.wallets.get('w-archived-b')?.archivedAt).toBe('2026-11-21T00:00:00.000Z');
  });

  it('masks archived wallets per TRANSFER slot: kept source clears, new destination does not', () => {
    const stored: EditableMovement = { ...STORED_TRANSFER, sourceWalletId: 'w-archived' };
    const movement: MovementInput = {
      type: 'transfer',
      amount: 10000,
      date: '2026-11-28',
      sourceWalletId: 'w-archived',
      destinationWalletId: 'w-archived-b',
    };
    const world = buildEditWorld(WALLETS, CATEGORIES, stored, movement);
    expect(world.wallets.get('w-archived')?.archivedAt).toBeNull();
    expect(world.wallets.get('w-archived-b')?.archivedAt).toBe('2026-11-21T00:00:00.000Z');
  });

  it('never clears the archive flag of an unchanged ACTIVE reference', () => {
    const movement: MovementInput = {
      type: 'income',
      amount: 250000,
      date: '2026-11-10',
      walletId: 'w-active',
      categoryId: 'c-salary',
    };
    const world = buildEditWorld(WALLETS, CATEGORIES, STORED_INCOME, movement);
    expect(world.wallets.get('w-active')?.archivedAt).toBeNull();
    expect(world.categories.get('c-salary')?.archivedAt).toBeNull();
  });
});

describe('picker helpers', () => {
  it('labels wallet and category options with emoji and name', () => {
    expect(walletOptions([WALLETS[0]])).toEqual([
      { id: 'w-active', openingDate: '2026-11-01', archivedAt: null, label: '💰 Espèces' },
    ]);
    expect(categoryOptions([CATEGORIES[0]])).toEqual([
      { id: 'c-salary', type: 'income', archivedAt: null, emoji: '💼', label: '💼 Salaire' },
    ]);
  });

  it('offers ONLY active wallets and matching active categories to the chips', () => {
    const wallets = selectableWallets(walletOptions(WALLETS));
    expect(wallets.map((wallet) => wallet.id)).toEqual(['w-active', 'w-late']);

    const incomeChips = categoriesForKind(categoryOptions(CATEGORIES), 'income');
    expect(incomeChips.map((category) => category.id)).toEqual(['c-salary']);

    const expenseChips = categoriesForKind(categoryOptions(CATEGORIES), 'expense');
    expect(expenseChips.map((category) => category.id)).toEqual(['c-food']);
  });

  it('reports the archived-kept reference name, and null for anything else', () => {
    expect(keptArchivedRef(WALLETS, 'w-archived')).toBe('Ancien portefeuille');
    expect(keptArchivedRef(WALLETS, 'w-active')).toBeNull();
    expect(keptArchivedRef(WALLETS, 'unknown')).toBeNull();
    expect(keptArchivedRef(WALLETS, '')).toBeNull();
    expect(keptArchivedRef(CATEGORIES, 'c-old-income')).toBe('Ancien revenu');
  });
});
