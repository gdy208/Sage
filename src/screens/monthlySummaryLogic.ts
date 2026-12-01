import type { MovementListRow } from '../db/repositories/movements';
import { toDomainMovement } from '../db/repositories/movements';
import { computeMonthTotals, isValidLocalDate, type YearMonth } from '../domain/balances';
import type { LocalDate } from '../domain/validation';

/**
 * Pure monthly-summary logic (issue #15): `YYYY-MM` month-key navigation
 * clamped to the current month, and the selected month's income, expense and
 * balance totals. No React, no SQL, no system clock: `today` is always an
 * explicit device-local date injected by the presentation layer (§4.5) and
 * the rows come from `listMovements`, already mapped by `toDomainMovement`.
 *
 * The summary's `balance` is the month's net movement (§6: revenus −
 * dépenses), never a wallet balance. `computeMonthTotals` excludes transfers
 * and opening amounts entirely (invariants 19 and 20), so this figure must
 * never be labelled "Solde du portefeuille" — that wording belongs to the
 * computed wallet balances of issue #16. The French labels live in
 * `frenchStrings.summary` (`balanceLabel` is "Solde du mois") and are
 * asserted in `__tests__/monthly-summary-logic.test.ts`.
 */

/** Income, expense and net movement of one selected calendar month. */
export interface MonthlySummary {
  readonly income: number;
  readonly expense: number;
  /** `income - expense`: the month's net movement, not a wallet balance. */
  readonly balance: number;
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function requireMonth(month: YearMonth): void {
  if (!MONTH_PATTERN.test(month)) {
    throw new Error(`monthlySummaryLogic: invalid month: "${month}"`);
  }
}

function requireLocalDate(date: LocalDate, name: string): void {
  if (!isValidLocalDate(date)) {
    throw new Error(`monthlySummaryLogic: invalid ${name}: "${date}"`);
  }
}

/**
 * `YYYY-MM` key of a local `YYYY-MM-DD` date — the month the presentation
 * layer treats as "current". Derived from the injected `today`, never from
 * the clock (§4.5), so month boundaries are the local calendar's (issue #15).
 *
 * @throws when `date` is not a valid local date.
 */
export function monthKeyOf(date: LocalDate): YearMonth {
  requireLocalDate(date, 'today');
  return date.slice(0, 7);
}

/**
 * Whether `month` lies after the month of `today`. A future month can never
 * be selected by the month switcher (issue #15: "reject future months").
 *
 * Both keys are canonical `YYYY-MM`, so plain string order is calendar order.
 *
 * @throws when `month` or `today` is invalid.
 */
export function isFutureMonth(month: YearMonth, today: LocalDate): boolean {
  requireMonth(month);
  return month > monthKeyOf(today);
}

/**
 * Shift a `YYYY-MM` key by `delta` months, crossing year boundaries in both
 * directions (`2026-01` → `2025-12`, `2026-12` → `2027-01`).
 *
 * @throws on an invalid month or when the shift would leave the representable
 *   year range (a negative year).
 */
function shiftMonth(month: YearMonth, delta: number): YearMonth {
  requireMonth(month);
  const year = Number(month.slice(0, 4));
  const monthOfYear = Number(month.slice(5, 7)) + delta;
  const shiftedYear = year + Math.floor((monthOfYear - 1) / 12);
  if (shiftedYear < 0) {
    throw new Error(`monthlySummaryLogic: month out of range: "${month}" + ${delta}`);
  }
  const shiftedMonth = ((((monthOfYear - 1) % 12) + 12) % 12) + 1;
  return `${String(shiftedYear).padStart(4, '0')}-${String(shiftedMonth).padStart(2, '0')}`;
}

/**
 * Collapse any month after the month of `today` to the current month: the
 * switcher can never move past the current month (issue #15).
 */
function clampToCurrentMonth(month: YearMonth, today: LocalDate): YearMonth {
  const current = monthKeyOf(today);
  return month > current ? current : month;
}

/**
 * Month before `month`, including the year boundary (`2026-01` → `2025-12`).
 * Never returns a future month: a future input clamps back to the current
 * month of `today`.
 *
 * @throws when `month` or `today` is invalid.
 */
export function previousMonth(month: YearMonth, today: LocalDate): YearMonth {
  requireMonth(month);
  return clampToCurrentMonth(shiftMonth(month, -1), today);
}

/**
 * Month after `month`, clamped to the current month of `today`: pressing
 * "next" on the current month — including December of the current year,
 * where the naive answer would be January next year — returns the current
 * month again, so no future month is ever reachable.
 *
 * @throws when `month` or `today` is invalid.
 */
export function nextMonth(month: YearMonth, today: LocalDate): YearMonth {
  requireMonth(month);
  return clampToCurrentMonth(shiftMonth(month, 1), today);
}

/**
 * Whether at least one row is dated inside `month`, using local calendar
 * month boundaries (the first seven characters of `YYYY-MM-DD`). Drives the
 * French empty state; a transfer alone still counts as a movement of the
 * month even though it never changes the totals.
 *
 * @throws when `month` is invalid.
 */
export function hasMovementsInMonth(rows: readonly MovementListRow[], month: YearMonth): boolean {
  requireMonth(month);
  return rows.some((row) => row.date.slice(0, 7) === month);
}

/**
 * Income, expense and balance of `month` for `rows` (issue #15).
 *
 * Rows are mapped to domain movements with `toDomainMovement` and totalled by
 * `computeMonthTotals` (§6), which counts only income and expense movements
 * dated inside the month: transfers and opening amounts are excluded by
 * construction (invariants 19 and 20), and rows of other months fall outside
 * the month window. Pure: no clock, no SQL, no mutation.
 *
 * @param rows every movement row, e.g. `listMovements` output.
 * @param month canonical `YYYY-MM` key.
 * @throws when `month`, a row's date/amount, or a row's wallet/category ids
 *   are invalid.
 */
export function computeMonthlySummary(
  rows: readonly MovementListRow[],
  month: YearMonth,
): MonthlySummary {
  requireMonth(month);
  const totals = computeMonthTotals(rows.map(toDomainMovement), month);
  return { income: totals.income, expense: totals.expense, balance: totals.net };
}
