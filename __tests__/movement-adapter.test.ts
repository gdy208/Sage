import {
  toDomainMovement,
  type MovementListRow,
  type MovementType,
} from '../src/db/repositories/movements';

/** One joined row with every field explicit, for adapter tests. */
function row(overrides: Partial<MovementListRow> = {}): MovementListRow {
  const type: MovementType = overrides.type ?? 'expense';
  return {
    id: 'm1',
    type,
    amount: 500,
    date: '2026-11-30',
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    note: null,
    walletId: type === 'transfer' ? null : 'w1',
    walletName: type === 'transfer' ? null : 'Cash',
    categoryId: type === 'transfer' ? null : 'c1',
    categoryName: type === 'transfer' ? null : 'Alimentation',
    categoryType: type === 'transfer' ? null : 'expense',
    sourceWalletId: type === 'transfer' ? 'w1' : null,
    sourceWalletName: type === 'transfer' ? 'Cash' : null,
    destinationWalletId: type === 'transfer' ? 'w2' : null,
    destinationWalletName: type === 'transfer' ? 'Épargne' : null,
    ...overrides,
  };
}

describe('toDomainMovement', () => {
  it('maps an expense row to a domain expense movement', () => {
    const movement = toDomainMovement(row());
    expect(movement).toEqual({
      id: 'm1',
      type: 'expense',
      amount: 500,
      date: '2026-11-30',
      createdAt: '2026-11-30T10:00:00.000Z',
      updatedAt: '2026-11-30T10:00:00.000Z',
      note: undefined,
      walletId: 'w1',
      categoryId: 'c1',
    });
  });

  it('maps an income row with its category', () => {
    const movement = toDomainMovement(
      row({ type: 'income', categoryType: 'income', categoryName: 'Salaire' }),
    );
    expect(movement.type).toBe('income');
    expect(movement.type === 'income' && movement.categoryId).toBe('c1');
  });

  it('maps a transfer row to both participant wallets', () => {
    const movement = toDomainMovement(row({ type: 'transfer' }));
    expect(movement.type).toBe('transfer');
    if (movement.type === 'transfer') {
      expect(movement.sourceWalletId).toBe('w1');
      expect(movement.destinationWalletId).toBe('w2');
    }
    expect('walletId' in movement).toBe(false);
  });

  it('carries a note through when present', () => {
    const movement = toDomainMovement(row({ note: 'Courses du week-end' }));
    expect(movement.note).toBe('Courses du week-end');
  });

  it('throws when an income/expense row misses its wallet or category id', () => {
    expect(() => toDomainMovement(row({ walletId: null }))).toThrow(/missing wallet or category/);
    expect(() => toDomainMovement(row({ categoryId: null }))).toThrow(/missing wallet or category/);
  });

  it('throws when a transfer row misses a participant wallet id', () => {
    expect(() => toDomainMovement(row({ type: 'transfer', sourceWalletId: null }))).toThrow(
      /missing wallet ids/,
    );
    expect(() => toDomainMovement(row({ type: 'transfer', destinationWalletId: null }))).toThrow(
      /missing wallet ids/,
    );
  });
});
