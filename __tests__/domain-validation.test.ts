import {
  VALIDATION_ERROR_CODES,
  validateDateNotFuture,
  validateLocalDate,
  validateMovement,
  validateMovementAmount,
  validateOpeningAmount,
  type CategoryRef,
  type ExpenseMovementInput,
  type IncomeMovementInput,
  type LocalDate,
  type TransferMovementInput,
  type ValidationErrorCode,
  type ValidationResult,
  type ValidationWorld,
  type WalletRef,
} from '../src/domain/validation';
import { frenchStrings } from '../src/strings/fr';

/** Injected device-local today: validation never reads the system clock. */
const TODAY: LocalDate = '2026-11-30';

/** Every code observed by this suite, asserted complete at the end of file. */
const observedCodes = new Set<ValidationErrorCode>();

function expectOk(result: ValidationResult): void {
  expect(result).toEqual({ ok: true });
}

function expectFailure(result: ValidationResult, code: ValidationErrorCode): void {
  expect(result).toEqual({ ok: false, code });
  if (!result.ok) {
    observedCodes.add(result.code);
  }
}

function buildWorld(): ValidationWorld {
  const wallets = new Map<string, WalletRef>([
    ['w-open', { id: 'w-open', openingDate: '2026-11-01', archivedAt: null }],
    ['w-late', { id: 'w-late', openingDate: '2026-11-10', archivedAt: null }],
    [
      'w-archived',
      { id: 'w-archived', openingDate: '2026-11-01', archivedAt: '2026-11-15T00:00:00.000Z' },
    ],
  ]);
  const categories = new Map<string, CategoryRef>([
    ['c-income', { id: 'c-income', type: 'income', archivedAt: null }],
    ['c-expense', { id: 'c-expense', type: 'expense', archivedAt: null }],
    [
      'c-expense-archived',
      {
        id: 'c-expense-archived',
        type: 'expense',
        archivedAt: '2026-11-15T00:00:00.000Z',
      },
    ],
  ]);
  return { wallets, categories };
}

function income(overrides: Partial<Omit<IncomeMovementInput, 'type'>> = {}): IncomeMovementInput {
  return {
    type: 'income',
    amount: 5000,
    date: '2026-11-20',
    walletId: 'w-open',
    categoryId: 'c-income',
    ...overrides,
  };
}

function expense(overrides: Partial<Omit<ExpenseMovementInput, 'type'>> = {}): ExpenseMovementInput {
  return {
    type: 'expense',
    amount: 2500,
    date: '2026-11-20',
    walletId: 'w-open',
    categoryId: 'c-expense',
    ...overrides,
  };
}

function transfer(
  overrides: Partial<Omit<TransferMovementInput, 'type'>> = {},
): TransferMovementInput {
  return {
    type: 'transfer',
    amount: 2000,
    date: '2026-11-20',
    sourceWalletId: 'w-open',
    destinationWalletId: 'w-late',
    ...overrides,
  };
}

describe('validateMovementAmount', () => {
  it('accepts positive integer FCFA amounts up to Number.MAX_SAFE_INTEGER', () => {
    expectOk(validateMovementAmount(1));
    expectOk(validateMovementAmount(10000));
    expectOk(validateMovementAmount(Number.MAX_SAFE_INTEGER));
  });

  it('rejects zero with amount_not_positive', () => {
    expectFailure(validateMovementAmount(0), 'amount_not_positive');
  });

  it('rejects a negative amount with amount_not_positive', () => {
    expectFailure(validateMovementAmount(-1), 'amount_not_positive');
    expectFailure(validateMovementAmount(-1000000), 'amount_not_positive');
  });

  it('rejects a fractional amount with amount_not_integer', () => {
    expectFailure(validateMovementAmount(10.5), 'amount_not_integer');
    expectFailure(validateMovementAmount(-0.01), 'amount_not_integer');
  });

  it('rejects non-finite amounts with amount_not_finite', () => {
    expectFailure(validateMovementAmount(Number.NaN), 'amount_not_finite');
    expectFailure(validateMovementAmount(Number.POSITIVE_INFINITY), 'amount_not_finite');
    expectFailure(validateMovementAmount(Number.NEGATIVE_INFINITY), 'amount_not_finite');
  });

  it('rejects integers beyond Number.MAX_SAFE_INTEGER with amount_unsafe_integer', () => {
    expectFailure(validateMovementAmount(2 ** 53), 'amount_unsafe_integer');
    expectFailure(validateMovementAmount(Number.MAX_SAFE_INTEGER + 2), 'amount_unsafe_integer');
  });
});

describe('validateOpeningAmount', () => {
  it('accepts zero and large non-negative amounts', () => {
    expectOk(validateOpeningAmount(0));
    expectOk(validateOpeningAmount(250000));
    expectOk(validateOpeningAmount(Number.MAX_SAFE_INTEGER));
  });

  it('rejects a negative opening amount with amount_negative', () => {
    expectFailure(validateOpeningAmount(-1), 'amount_negative');
    expectFailure(validateOpeningAmount(-1000), 'amount_negative');
  });

  it('rejects fractional and non-finite opening amounts', () => {
    expectFailure(validateOpeningAmount(10.5), 'amount_not_integer');
    expectFailure(validateOpeningAmount(Number.NaN), 'amount_not_finite');
  });

  it('rejects unsafe opening integers with amount_unsafe_integer', () => {
    expectFailure(validateOpeningAmount(2 ** 53), 'amount_unsafe_integer');
  });
});

describe('validateLocalDate', () => {
  it('accepts real Gregorian dates, including leap days', () => {
    expectOk(validateLocalDate('2026-11-29'));
    expectOk(validateLocalDate('2024-02-29'));
    expectOk(validateLocalDate('2026-12-31'));
    expectOk(validateLocalDate('2000-02-29'));
  });

  it('rejects impossible calendar dates with date_invalid', () => {
    expectFailure(validateLocalDate('2026-02-30'), 'date_invalid');
    expectFailure(validateLocalDate('2026-04-31'), 'date_invalid');
    expectFailure(validateLocalDate('2026-02-29'), 'date_invalid');
    expectFailure(validateLocalDate('2026-13-01'), 'date_invalid');
    expectFailure(validateLocalDate('2026-00-10'), 'date_invalid');
    expectFailure(validateLocalDate('2026-11-00'), 'date_invalid');
    expectFailure(validateLocalDate('2026-11-32'), 'date_invalid');
  });

  it('rejects malformed strings with date_invalid', () => {
    expectFailure(validateLocalDate(''), 'date_invalid');
    expectFailure(validateLocalDate('not-a-date'), 'date_invalid');
    expectFailure(validateLocalDate('2026-2-3'), 'date_invalid');
    expectFailure(validateLocalDate('26-11-29'), 'date_invalid');
    expectFailure(validateLocalDate('2026-11-29T00:00:00.000Z'), 'date_invalid');
  });
});

describe('validateDateNotFuture', () => {
  it('accepts the injected today and any past date', () => {
    expectOk(validateDateNotFuture(TODAY, TODAY));
    expectOk(validateDateNotFuture('2026-11-29', TODAY));
    expectOk(validateDateNotFuture('1999-01-01', TODAY));
  });

  it('rejects a date after the injected today with date_in_future', () => {
    expectFailure(validateDateNotFuture('2026-12-01', TODAY), 'date_in_future');
    expectFailure(validateDateNotFuture('2027-01-01', TODAY), 'date_in_future');
  });

  it('reports date_invalid for malformed dates and malformed today', () => {
    expectFailure(validateDateNotFuture('2026-02-30', TODAY), 'date_invalid');
    expectFailure(validateDateNotFuture('yesterday', TODAY), 'date_invalid');
    expectFailure(validateDateNotFuture(TODAY, 'today'), 'date_invalid');
  });
});

describe('validateMovement', () => {
  it('accepts a valid income movement', () => {
    expectOk(validateMovement(income(), buildWorld(), TODAY));
  });

  it('accepts a valid expense movement', () => {
    expectOk(validateMovement(expense(), buildWorld(), TODAY));
  });

  it('accepts a transfer dated on the later of both opening dates', () => {
    // w-open opens 2026-11-01, w-late opens 2026-11-10: the later date passes.
    expectOk(validateMovement(transfer({ date: '2026-11-10' }), buildWorld(), TODAY));
  });

  it('accepts a movement dated exactly on the injected today', () => {
    expectOk(validateMovement(income({ date: TODAY }), buildWorld(), TODAY));
  });

  it('accepts a movement dated exactly on the wallet opening date', () => {
    expectOk(validateMovement(income({ date: '2026-11-01' }), buildWorld(), TODAY));
  });

  it('rejects a movement dated after the injected today', () => {
    expectFailure(
      validateMovement(income({ date: '2026-12-01' }), buildWorld(), TODAY),
      'date_in_future',
    );
  });

  it('rejects an impossible movement calendar date', () => {
    expectFailure(
      validateMovement(income({ date: '2026-02-30' }), buildWorld(), TODAY),
      'date_invalid',
    );
  });

  it('rejects a zero-amount movement end to end', () => {
    expectFailure(validateMovement(income({ amount: 0 }), buildWorld(), TODAY), 'amount_not_positive');
    expectFailure(
      validateMovement(income({ amount: -500 }), buildWorld(), TODAY),
      'amount_not_positive',
    );
  });

  it('rejects an unsafe movement amount end to end', () => {
    expectFailure(
      validateMovement(income({ amount: 2 ** 53 }), buildWorld(), TODAY),
      'amount_unsafe_integer',
    );
  });

  it('rejects an income movement carrying an expense category', () => {
    expectFailure(
      validateMovement(income({ categoryId: 'c-expense' }), buildWorld(), TODAY),
      'category_kind_mismatch',
    );
  });

  it('rejects an expense movement carrying an income category', () => {
    expectFailure(
      validateMovement(expense({ categoryId: 'c-income' }), buildWorld(), TODAY),
      'category_kind_mismatch',
    );
  });

  it('rejects a movement on an archived wallet', () => {
    expectFailure(
      validateMovement(income({ walletId: 'w-archived' }), buildWorld(), TODAY),
      'wallet_archived',
    );
  });

  it('rejects a movement using an archived category', () => {
    expectFailure(
      validateMovement(expense({ categoryId: 'c-expense-archived' }), buildWorld(), TODAY),
      'category_archived',
    );
  });

  it('rejects an unknown wallet', () => {
    expectFailure(
      validateMovement(income({ walletId: 'w-missing' }), buildWorld(), TODAY),
      'wallet_not_found',
    );
  });

  it('rejects an unknown category', () => {
    expectFailure(
      validateMovement(income({ categoryId: 'c-missing' }), buildWorld(), TODAY),
      'category_not_found',
    );
  });

  it('rejects an income dated before its wallet opening date', () => {
    expectFailure(
      validateMovement(income({ date: '2026-10-31' }), buildWorld(), TODAY),
      'movement_before_wallet_opening',
    );
  });

  it('rejects a transfer dated before the SOURCE wallet opening date', () => {
    // Source w-late opens 2026-11-10 (fails); destination w-open opened
    // 2026-11-01 and would pass on its own — the source is checked too.
    expectFailure(
      validateMovement(
        transfer({ sourceWalletId: 'w-late', destinationWalletId: 'w-open', date: '2026-11-05' }),
        buildWorld(),
        TODAY,
      ),
      'movement_before_wallet_opening',
    );
  });

  it('rejects a transfer dated before the DESTINATION wallet opening date', () => {
    // Source w-open opened 2026-11-01 and passes; destination w-late opens
    // 2026-11-10 — checked independently of the source.
    expectFailure(
      validateMovement(
        transfer({ sourceWalletId: 'w-open', destinationWalletId: 'w-late', date: '2026-11-05' }),
        buildWorld(),
        TODAY,
      ),
      'movement_before_wallet_opening',
    );
  });

  it('rejects a transfer between the same wallet', () => {
    expectFailure(
      validateMovement(
        transfer({ sourceWalletId: 'w-open', destinationWalletId: 'w-open' }),
        buildWorld(),
        TODAY,
      ),
      'transfer_same_wallet',
    );
  });

  it('rejects a transfer whose source wallet is archived', () => {
    expectFailure(
      validateMovement(
        transfer({ sourceWalletId: 'w-archived', destinationWalletId: 'w-open' }),
        buildWorld(),
        TODAY,
      ),
      'wallet_archived',
    );
  });
});

describe('French validation messages', () => {
  it('maps every validation error code to a French message', () => {
    for (const code of VALIDATION_ERROR_CODES) {
      const message = frenchStrings.validationErrors[code];
      expect(typeof message).toBe('string');
      expect(message.length).toBeGreaterThan(0);
    }
  });
});

describe('validation error code coverage', () => {
  it('exercises every exported validation error code', () => {
    expect([...observedCodes].sort()).toEqual([...VALIDATION_ERROR_CODES].sort());
  });
});
