import {
  VALIDATION_ERROR_CODES,
  type CategoryType,
  type LocalDate,
  type ValidationErrorCode,
  type ValidationWorld,
} from '../src/domain/validation';
import {
  buildValidationWorld,
  categoriesForKind,
  createMovementDraft,
  formatAmountText,
  parseFcfaAmount,
  selectableWallets,
  submitMovementDraft,
  type CategoryOption,
  type DraftMovementPayload,
  type MovementDraft,
  type WalletOption,
} from '../src/domain/movementDraft';
import { frenchStrings } from '../src/strings/fr';

/** Injected device-local today: nothing here reads the system clock. */
const TODAY: LocalDate = '2026-11-30';

/** Every code observed by this suite, asserted at the end of the file. */
const observedCodes = new Set<ValidationErrorCode>();

const WALLETS: readonly WalletOption[] = [
  { id: 'w-active', label: 'Espèces', openingDate: '2026-11-01', archivedAt: null },
  { id: 'w-late', label: 'Banque', openingDate: '2026-11-15', archivedAt: null },
  {
    id: 'w-archived',
    label: 'Ancien portefeuille',
    openingDate: '2026-11-01',
    archivedAt: '2026-11-20T00:00:00.000Z',
  },
];

const CATEGORIES: readonly CategoryOption[] = [
  { id: 'c-salary', label: 'Salaire', emoji: '💼', type: 'income', archivedAt: null },
  { id: 'c-gift', label: 'Cadeau', emoji: '🎁', type: 'income', archivedAt: null },
  { id: 'c-food', label: 'Alimentation', emoji: '🍎', type: 'expense', archivedAt: null },
  { id: 'c-taxi', label: 'Taxi', emoji: '🚕', type: 'expense', archivedAt: null },
  {
    id: 'c-old',
    label: 'Ancienne catégorie',
    emoji: '🗂️',
    type: 'expense',
    archivedAt: '2026-11-20T00:00:00.000Z',
  },
];

function buildWorld(): ValidationWorld {
  return buildValidationWorld(WALLETS, CATEGORIES);
}

/** A fully valid draft; each test overrides only what it exercises. */
function draft(overrides: Partial<MovementDraft> = {}): MovementDraft {
  return {
    amountText: '5000',
    walletId: 'w-active',
    categoryId: 'c-food',
    date: '2026-11-20',
    note: '',
    ...overrides,
  };
}

function expectOk(result: ReturnType<typeof submitMovementDraft>): DraftMovementPayload {
  if (!result.ok) {
    throw new Error(`expected ok, got code: ${result.code}`);
  }
  return result.payload;
}

function expectFailure(
  kind: CategoryType,
  value: MovementDraft,
  code: ValidationErrorCode,
  today: LocalDate = TODAY,
): void {
  const result = submitMovementDraft(kind, value, buildWorld(), today);
  expect(result).toEqual({ ok: false, code });
  if (!result.ok) {
    observedCodes.add(result.code);
  }
}

describe('parseFcfaAmount', () => {
  it('parses empty text to 0 so an untouched amount fails as not positive', () => {
    expect(parseFcfaAmount('')).toBe(0);
  });

  it('parses plain integers', () => {
    expect(parseFcfaAmount('5000')).toBe(5000);
    expect(parseFcfaAmount('0')).toBe(0);
    expect(parseFcfaAmount('-500')).toBe(-500);
  });

  it('parses zero-padded digits as one number', () => {
    expect(parseFcfaAmount('007')).toBe(7);
  });

  it('strips spaces and non-breaking spaces used as group separators', () => {
    expect(parseFcfaAmount('10 000')).toBe(10000);
    expect(parseFcfaAmount('10\u00A0000')).toBe(10000);
    expect(parseFcfaAmount('  2500  ')).toBe(2500);
  });

  it('parses fractional text to a fractional number (rejected later as non-integer)', () => {
    expect(parseFcfaAmount('12.5')).toBe(12.5);
  });

  it('returns NaN for text that is not a number', () => {
    expect(Number.isNaN(parseFcfaAmount('abc'))).toBe(true);
    expect(Number.isNaN(parseFcfaAmount('12,5'))).toBe(true);
    expect(Number.isNaN(parseFcfaAmount('10F'))).toBe(true);
    expect(Number.isNaN(parseFcfaAmount('-'))).toBe(true);
  });

  it('parses large safe integers exactly', () => {
    expect(parseFcfaAmount('9007199254740991')).toBe(Number.MAX_SAFE_INTEGER);
    expect(Number.isSafeInteger(parseFcfaAmount('999999999999'))).toBe(true);
  });

  it('parses integers beyond MAX_SAFE_INTEGER to unsafe values', () => {
    const above = parseFcfaAmount('9007199254740992');
    expect(Number.isInteger(above)).toBe(true);
    expect(Number.isSafeInteger(above)).toBe(false);
    expect(Number.isSafeInteger(parseFcfaAmount('999999999999999999999'))).toBe(false);
  });
});

describe('formatAmountText', () => {
  it('formats parsed amounts in French FCFA form', () => {
    expect(formatAmountText('10000')).toBe('10\u00A0000 F');
    expect(formatAmountText('0')).toBe('0 F');
    expect(formatAmountText('12.5')).toBe('12,5 F');
  });

  it('shows an empty preview for unparseable text', () => {
    expect(formatAmountText('abc')).toBe('');
  });
});

describe('createMovementDraft', () => {
  it('defaults the date to the injected today and leaves the rest empty', () => {
    expect(createMovementDraft(TODAY)).toEqual({
      amountText: '',
      walletId: '',
      categoryId: '',
      date: TODAY,
      note: '',
    });
  });
});

describe('submitMovementDraft — success paths', () => {
  it('builds a validated income movement and trims the note', () => {
    const payload = expectOk(
      submitMovementDraft(
        'income',
        draft({ categoryId: 'c-salary', note: '  Novembre  ' }),
        buildWorld(),
        TODAY,
      ),
    );
    expect(payload.movement).toEqual({
      type: 'income',
      amount: 5000,
      date: '2026-11-20',
      walletId: 'w-active',
      categoryId: 'c-salary',
    });
    expect(payload.note).toBe('Novembre');
  });

  it('builds a validated expense movement', () => {
    const payload = expectOk(submitMovementDraft('expense', draft(), buildWorld(), TODAY));
    expect(payload.movement.type).toBe('expense');
    expect(payload.movement.amount).toBe(5000);
  });

  it('accepts an empty note', () => {
    const payload = expectOk(submitMovementDraft('expense', draft({ note: '   ' }), buildWorld(), TODAY));
    expect(payload.note).toBe('');
  });

  it('falls back to today when the date field is empty', () => {
    const payload = expectOk(submitMovementDraft('expense', draft({ date: '' }), buildWorld(), TODAY));
    expect(payload.movement.date).toBe(TODAY);
  });

  it('parses the typed amount text into integer FCFA', () => {
    const payload = expectOk(
      submitMovementDraft('expense', draft({ amountText: '10 000' }), buildWorld(), TODAY),
    );
    expect(payload.movement.amount).toBe(10000);
  });

  it('accepts the largest safe integer amount', () => {
    const payload = expectOk(
      submitMovementDraft('expense', draft({ amountText: '9007199254740991' }), buildWorld(), TODAY),
    );
    expect(payload.movement.amount).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('accepts today itself as the movement date', () => {
    const payload = expectOk(submitMovementDraft('expense', draft({ date: TODAY }), buildWorld(), TODAY));
    expect(payload.movement.date).toBe(TODAY);
  });
});

describe('submitMovementDraft — failure paths', () => {
  it('rejects an empty amount as not positive', () => {
    expectFailure('expense', draft({ amountText: '' }), 'amount_not_positive');
  });

  it('rejects a zero amount', () => {
    expectFailure('income', draft({ amountText: '0' }), 'amount_not_positive');
  });

  it('rejects a negative amount', () => {
    expectFailure('expense', draft({ amountText: '-500' }), 'amount_not_positive');
  });

  it('rejects fractional text as not an integer', () => {
    expectFailure('expense', draft({ amountText: '12.5' }), 'amount_not_integer');
  });

  it('rejects non-numeric text as not finite', () => {
    expectFailure('expense', draft({ amountText: 'abc' }), 'amount_not_finite');
  });

  it('rejects an amount above MAX_SAFE_INTEGER', () => {
    expectFailure('expense', draft({ amountText: '9007199254740992' }), 'amount_unsafe_integer');
  });

  it('rejects a malformed date', () => {
    expectFailure('expense', draft({ date: '2026-02-30' }), 'date_invalid');
  });

  it('rejects a future date against the injected today', () => {
    expectFailure('expense', draft({ date: '2026-12-01' }), 'date_in_future', TODAY);
  });

  it('accepts the same date when the injected today allows it', () => {
    const payload = expectOk(
      submitMovementDraft('expense', draft({ date: '2026-12-01' }), buildWorld(), '2026-12-31'),
    );
    expect(payload.movement.date).toBe('2026-12-01');
  });

  it('rejects an unknown wallet', () => {
    expectFailure('expense', draft({ walletId: 'missing' }), 'wallet_not_found');
  });

  it('rejects an empty wallet selection', () => {
    expectFailure('expense', draft({ walletId: '' }), 'wallet_not_found');
  });

  it('rejects an archived wallet', () => {
    expectFailure('expense', draft({ walletId: 'w-archived' }), 'wallet_archived');
  });

  it('rejects a movement dated before the wallet opening', () => {
    expectFailure('expense', draft({ walletId: 'w-late', date: '2026-11-10' }), 'movement_before_wallet_opening');
  });

  it('rejects an unknown category', () => {
    expectFailure('expense', draft({ categoryId: 'missing' }), 'category_not_found');
  });

  it('rejects an empty category selection', () => {
    expectFailure('expense', draft({ categoryId: '' }), 'category_not_found');
  });

  it('rejects an archived category', () => {
    expectFailure('expense', draft({ categoryId: 'c-old' }), 'category_archived');
  });

  it('rejects an expense category used for an income movement', () => {
    expectFailure('income', draft({ categoryId: 'c-food' }), 'category_kind_mismatch');
  });

  it('rejects an income category used for an expense movement', () => {
    expectFailure('expense', draft({ categoryId: 'c-salary' }), 'category_kind_mismatch');
  });

  it('reports the amount code before relationship codes', () => {
    expectFailure(
      'expense',
      draft({ amountText: '', walletId: 'missing', categoryId: 'missing' }),
      'amount_not_positive',
    );
  });
});

describe('category and wallet filtering', () => {
  it('keeps only income categories for kind income', () => {
    const result = categoriesForKind(CATEGORIES, 'income');
    expect(result.map((category) => category.id)).toEqual(['c-salary', 'c-gift']);
    expect(result.every((category) => category.type === 'income')).toBe(true);
  });

  it('keeps only expense categories for kind expense', () => {
    const result = categoriesForKind(CATEGORIES, 'expense');
    expect(result.map((category) => category.id)).toEqual(['c-food', 'c-taxi']);
    expect(result.every((category) => category.type === 'expense')).toBe(true);
  });

  it('hides archived categories from the chips', () => {
    const ids = [
      ...categoriesForKind(CATEGORIES, 'income').map((category) => category.id),
      ...categoriesForKind(CATEGORIES, 'expense').map((category) => category.id),
    ];
    expect(ids).not.toContain('c-old');
  });

  it('hides archived wallets from the selector', () => {
    expect(selectableWallets(WALLETS).map((wallet) => wallet.id)).toEqual(['w-active', 'w-late']);
  });

  it('keeps emoji and label on every option', () => {
    for (const category of categoriesForKind(CATEGORIES, 'expense')) {
      expect(category.emoji.length).toBeGreaterThan(0);
      expect(category.label.length).toBeGreaterThan(0);
    }
  });
});

describe('french messages for observed codes', () => {
  it('has a French message for every error code the draft layer can produce', () => {
    // Exercise one draft per observable code. Two of the 14 codes are
    // unreachable from this entry form by design (issue #11): no transfer
    // UI, and `amount_negative` belongs to opening balances, not movements.
    expectFailure('expense', draft({ amountText: '' }), 'amount_not_positive');
    expectFailure('expense', draft({ amountText: '12.5' }), 'amount_not_integer');
    expectFailure('expense', draft({ amountText: 'abc' }), 'amount_not_finite');
    expectFailure('expense', draft({ amountText: '9007199254740992' }), 'amount_unsafe_integer');
    expectFailure('expense', draft({ amountText: '-1' }), 'amount_not_positive');
    expectFailure('expense', draft({ date: 'not-a-date' }), 'date_invalid');
    expectFailure('expense', draft({ date: '2099-01-01' }), 'date_in_future');
    expectFailure('expense', draft({ walletId: 'w-late', date: '2026-11-01' }), 'movement_before_wallet_opening');
    expectFailure('expense', draft({ walletId: 'nope' }), 'wallet_not_found');
    expectFailure('expense', draft({ walletId: 'w-archived' }), 'wallet_archived');
    expectFailure('expense', draft({ categoryId: 'nope' }), 'category_not_found');
    expectFailure('expense', draft({ categoryId: 'c-old' }), 'category_archived');
    expectFailure('income', draft({ categoryId: 'c-food' }), 'category_kind_mismatch');

    for (const code of observedCodes) {
      const message: string | undefined = frenchStrings.validationErrors[code];
      expect(typeof message).toBe('string');
      expect((message ?? '').length).toBeGreaterThan(0);
    }

    const unreachable: readonly ValidationErrorCode[] = ['transfer_same_wallet', 'amount_negative'];
    const expected = VALIDATION_ERROR_CODES.filter((code) => !unreachable.includes(code));
    expect([...observedCodes].sort()).toEqual([...expected].sort());
  });
});
