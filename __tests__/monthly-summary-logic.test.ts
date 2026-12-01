import type { MovementListRow } from '../src/db/repositories/movements';
import { formatFcfa, formatFrenchMonth } from '../src/domain/format';
import { frenchStrings } from '../src/strings/fr';
import {
  computeMonthlySummary,
  hasMovementsInMonth,
  isFutureMonth,
  monthKeyOf,
  nextMonth,
  previousMonth,
} from '../src/screens/monthlySummaryLogic';

/** Injected "today" for every clamp below: no test reads the clock (§4.5). */
const TODAY = '2026-11-30';
const STAMP = '2026-11-01T08:00:00.000Z';

/**
 * Full `listMovements`-shaped row: callers pass only the fields that differ.
 * Transfer rows get both wallet ids and null wallet/category columns, income
 * and expense rows get one wallet plus a category of their own type — exactly
 * what `toDomainMovement` expects from the data layer.
 */
function movementRow(
  overrides: Partial<MovementListRow> & Pick<MovementListRow, 'id' | 'type' | 'date'>,
): MovementListRow {
  const transfer = overrides.type === 'transfer';
  const categoryType =
    overrides.type === 'income' || overrides.type === 'expense' ? overrides.type : null;
  return {
    amount: 1000,
    createdAt: STAMP,
    updatedAt: STAMP,
    note: null,
    walletId: transfer ? null : 'w1',
    walletName: transfer ? null : 'Cash',
    categoryId: transfer ? null : 'c1',
    categoryName: transfer ? null : 'Salaire',
    categoryType: transfer ? null : categoryType,
    sourceWalletId: transfer ? 'w1' : null,
    sourceWalletName: transfer ? 'Cash' : null,
    destinationWalletId: transfer ? 'w2' : null,
    destinationWalletName: transfer ? 'Épargne' : null,
    ...overrides,
  };
}

const IN_NOV = movementRow({ id: 'm-in', type: 'income', amount: 10000, date: '2026-11-05' });
const OUT_NOV = movementRow({ id: 'm-out', type: 'expense', amount: 3000, date: '2026-11-12' });
const TRANSFER_NOV = movementRow({ id: 't-nov', type: 'transfer', amount: 7000, date: '2026-11-20' });
const IN_OCT = movementRow({ id: 'm-oct', type: 'income', amount: 99999, date: '2026-10-15' });
const OUT_DEC = movementRow({ id: 'm-dec', type: 'expense', amount: 4242, date: '2026-12-01' });

describe('monthKeyOf', () => {
  it('derives the local YYYY-MM current month from the injected today', () => {
    expect(monthKeyOf('2026-11-30')).toBe('2026-11');
    expect(monthKeyOf('2026-12-01')).toBe('2026-12');
    expect(monthKeyOf('2027-01-31')).toBe('2027-01');
  });

  it('rejects an invalid injected today instead of guessing', () => {
    expect(() => monthKeyOf('2026-13-01')).toThrow('invalid today');
    expect(() => monthKeyOf('2026-02-30')).toThrow('invalid today');
    expect(() => monthKeyOf('not-a-date')).toThrow('invalid today');
  });
});

describe('isFutureMonth', () => {
  it('flags only months after the month of today', () => {
    expect(isFutureMonth('2026-12', TODAY)).toBe(true);
    expect(isFutureMonth('2026-11', TODAY)).toBe(false);
    expect(isFutureMonth('2026-10', TODAY)).toBe(false);
    // Same month, any day: the current month is never future.
    expect(isFutureMonth('2026-11', '2026-11-01')).toBe(false);
  });

  it('compares across the year boundary', () => {
    expect(isFutureMonth('2027-01', '2026-12-31')).toBe(true);
    expect(isFutureMonth('2026-12', '2026-12-31')).toBe(false);
    expect(isFutureMonth('2025-12', '2026-01-01')).toBe(false);
  });

  it('throws on an invalid month key or invalid today', () => {
    expect(() => isFutureMonth('2026-13', TODAY)).toThrow('invalid month');
    expect(() => isFutureMonth('2026-1', TODAY)).toThrow('invalid month');
    expect(() => isFutureMonth('2026-12', '2026-11-31')).toThrow('invalid today');
  });
});

describe('nextMonth', () => {
  it('advances inside the current year', () => {
    expect(nextMonth('2026-09', TODAY)).toBe('2026-10');
    expect(nextMonth('2026-10', TODAY)).toBe('2026-11');
  });

  it('clamps on the current month so the switcher cannot enter a future month', () => {
    expect(nextMonth('2026-11', TODAY)).toBe('2026-11');
  });

  it('clamps at the December → January year boundary', () => {
    // Naive increment would give 2027-01, a future month: forbidden.
    expect(nextMonth('2026-12', '2026-12-15')).toBe('2026-12');
    expect(nextMonth('2026-12', '2026-12-31')).toBe('2026-12');
    expect(nextMonth('2026-11', '2026-11-30')).toBe('2026-11');
  });

  it('advances across the year boundary once the new year has begun', () => {
    expect(nextMonth('2026-12', '2027-01-05')).toBe('2027-01');
    expect(nextMonth('2026-11', '2027-01-05')).toBe('2026-12');
  });

  it('snaps an already-future month back to the current month', () => {
    expect(nextMonth('2027-03', TODAY)).toBe('2026-11');
  });

  it('throws on an invalid month key or invalid today', () => {
    expect(() => nextMonth('2027-13', TODAY)).toThrow('invalid month');
    expect(() => nextMonth('2026-11', '2026-11-40')).toThrow('invalid today');
  });
});

describe('previousMonth', () => {
  it('goes back inside the current year', () => {
    expect(previousMonth('2026-11', TODAY)).toBe('2026-10');
    expect(previousMonth('2026-02', TODAY)).toBe('2026-01');
  });

  it('crosses the year boundary backwards', () => {
    expect(previousMonth('2026-01', TODAY)).toBe('2025-12');
  });

  it('clamps an already-future month back to the current month', () => {
    expect(previousMonth('2027-01', TODAY)).toBe('2026-11');
  });

  it('throws on an invalid month key and refuses to shift before year zero', () => {
    expect(() => previousMonth('2026-13', TODAY)).toThrow('invalid month');
    expect(() => previousMonth('0000-01', TODAY)).toThrow('out of range');
  });
});

describe('computeMonthlySummary', () => {
  it('totals income and expense of the selected month into income, expense and balance', () => {
    const rows = [IN_NOV, OUT_NOV, IN_OCT, OUT_DEC];
    expect(computeMonthlySummary(rows, '2026-11')).toEqual({
      income: 10000,
      expense: 3000,
      balance: 7000,
    });
    // The balance is exactly revenus − dépenses (§6).
    const summary = computeMonthlySummary(rows, '2026-11');
    expect(summary.balance).toBe(summary.income - summary.expense);
  });

  it('never counts a transfer row (invariant 19)', () => {
    const withoutTransfer = computeMonthlySummary([IN_NOV, OUT_NOV], '2026-11');
    const withTransfer = computeMonthlySummary([IN_NOV, OUT_NOV, TRANSFER_NOV], '2026-11');
    expect(withTransfer).toEqual(withoutTransfer);
    expect(withTransfer).toEqual({ income: 10000, expense: 3000, balance: 7000 });
  });

  it('uses local calendar month boundaries, excluding rows of other months', () => {
    const rows = [IN_NOV, OUT_NOV, IN_OCT, OUT_DEC];
    expect(computeMonthlySummary(rows, '2026-10')).toEqual({
      income: 99999,
      expense: 0,
      balance: 99999,
    });
    expect(computeMonthlySummary(rows, '2026-12')).toEqual({
      income: 0,
      expense: 4242,
      balance: -4242,
    });
  });

  it('returns zeros for a month with no movements', () => {
    expect(computeMonthlySummary([], '2026-11')).toEqual({ income: 0, expense: 0, balance: 0 });
    expect(computeMonthlySummary([IN_NOV], '2026-01')).toEqual({
      income: 0,
      expense: 0,
      balance: 0,
    });
  });

  it('keeps a negative balance signed and formats every amount in French FCFA', () => {
    const overspent = [
      movementRow({ id: 'm-small-in', type: 'income', amount: 1000, date: '2026-11-01' }),
      movementRow({ id: 'm-big-out', type: 'expense', amount: 2500, date: '2026-11-02' }),
    ];
    const summary = computeMonthlySummary(overspent, '2026-11');
    expect(summary).toEqual({ income: 1000, expense: 2500, balance: -1500 });

    // Exact strings: U+00A0 groups thousands, negatives keep a minus sign.
    expect(formatFcfa(summary.income)).toBe('1\u00A0000 F');
    expect(formatFcfa(summary.balance)).toBe('-1\u00A0500 F');
    expect(formatFcfa(10000)).toBe('10\u00A0000 F');
    expect(formatFcfa(0)).toBe('0 F');

    const positive = computeMonthlySummary([IN_NOV, OUT_NOV], '2026-11');
    expect(formatFcfa(positive.income)).toBe('10\u00A0000 F');
    expect(formatFcfa(positive.expense)).toBe('3\u00A0000 F');
    expect(formatFcfa(positive.balance)).toBe('7\u00A0000 F');
  });

  it('throws on an invalid month key', () => {
    expect(() => computeMonthlySummary([], '2026-13')).toThrow('invalid month');
    expect(() => computeMonthlySummary([], 'November')).toThrow('invalid month');
  });
});

describe('hasMovementsInMonth', () => {
  it('reports whether any row is dated inside the month', () => {
    expect(hasMovementsInMonth([], '2026-11')).toBe(false);
    expect(hasMovementsInMonth([IN_OCT, OUT_DEC], '2026-11')).toBe(false);
    expect(hasMovementsInMonth([IN_NOV, OUT_DEC], '2026-11')).toBe(true);
    // A transfer alone still is a movement of the month, even though it
    // never changes the totals — only the empty state depends on this.
    expect(hasMovementsInMonth([TRANSFER_NOV], '2026-11')).toBe(true);
  });

  it('throws on an invalid month key', () => {
    expect(() => hasMovementsInMonth([], '2026-13')).toThrow('invalid month');
  });
});

describe('French labels of the summary (issue #15 vs #16)', () => {
  it('labels the three rows Revenus, Dépenses and Solde du mois', () => {
    expect(frenchStrings.summary.incomeLabel).toBe('Revenus');
    expect(frenchStrings.summary.expenseLabel).toBe('Dépenses');
    expect(frenchStrings.summary.balanceLabel).toBe('Solde du mois');
  });

  it('never labels the monthly balance with wallet-balance wording', () => {
    expect(frenchStrings.summary.balanceLabel).not.toBe('Solde du portefeuille');
    expect(frenchStrings.summary.balanceLabel.toLowerCase()).not.toContain('portefeuille');
    // Nothing inside the summary block may read like a wallet balance.
    expect(JSON.stringify(frenchStrings.summary).toLowerCase()).not.toContain('portefeuille');
  });

  it('provides the French navigation, title, close and empty-state strings', () => {
    expect(frenchStrings.summary.title).toBe('Résumé');
    expect(frenchStrings.summary.close).toBe('Fermer');
    expect(frenchStrings.summary.previousMonth).toBe('Mois précédent');
    expect(frenchStrings.summary.nextMonth).toBe('Mois suivant');
    expect(frenchStrings.summary.empty).toBe('Aucun mouvement pour ce mois.');
    expect(frenchStrings.summary.loading).toBe('Chargement des mouvements…');
    expect(frenchStrings.summary.loadError).toBe(
      'Impossible de charger les mouvements. Réessayez.',
    );
  });
});

describe('formatFrenchMonth', () => {
  it('renders month keys as French month headers', () => {
    expect(formatFrenchMonth('2026-11')).toBe('novembre 2026');
    expect(formatFrenchMonth('2026-12')).toBe('décembre 2026');
    expect(formatFrenchMonth('2027-01')).toBe('janvier 2027');
    expect(formatFrenchMonth('2027-02')).toBe('février 2027');
  });

  it('throws on an invalid month key', () => {
    expect(() => formatFrenchMonth('2026-13')).toThrow(RangeError);
    expect(() => formatFrenchMonth('2026-1')).toThrow(RangeError);
    expect(() => formatFrenchMonth('')).toThrow(RangeError);
  });
});
