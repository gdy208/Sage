import type { YearMonth } from './balances';
import { validateLocalDate, type LocalDate } from './validation';

/**
 * French display formatting for user-facing values (AGENTS.md: the
 * application UI is French). This is the presentation-side counterpart to the
 * language-free results of `validation.ts`; it never reads the system clock —
 * dates are plain local strings, parsed by hand.
 */

/** Non-breaking space (U+00A0) that groups thousands, as in `10 000 F`. */
const GROUP_SEPARATOR = '\u00A0';

const FRENCH_MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

/**
 * Format an integer FCFA amount for display.
 *
 * `formatFcfa(10000)` → `'10 000 F'` (U+00A0 group separators),
 * `formatFcfa(0)` → `'0 F'`, `formatFcfa(-1500)` → `'-1 500 F'`,
 * `formatFcfa(Number.MAX_SAFE_INTEGER)` → `'9 007 199 254 740 991 F'`.
 *
 * Amounts are validated upstream by `validateMovementAmount`, so callers pass
 * a finite safe integer; an unexpected fractional value is displayed with a
 * French decimal comma instead of being silently rounded away.
 */
export function formatFcfa(amount: number): string {
  const isNegative = amount < 0;
  const [integerPart, fractionPart] = String(Math.abs(amount)).split('.');
  const groups: string[] = [];
  for (let end = integerPart.length; end > 0; end -= 3) {
    groups.unshift(integerPart.slice(Math.max(0, end - 3), end));
  }
  const decimals = fractionPart === undefined ? '' : `,${fractionPart}`;
  return `${isNegative ? '-' : ''}${groups.join(GROUP_SEPARATOR)}${decimals} F`;
}

/**
 * Format a local `YYYY-MM-DD` date in French long form:
 * `formatFrenchDate('2026-11-29')` → `'29 novembre 2026'` — day number,
 * long French month name, then year.
 *
 * The string is parsed by hand (no `Date` object), so the calendar day can
 * never shift through timezone conversion (§4.3: these are local calendar
 * dates, not UTC instants).
 *
 * @throws RangeError when `date` is not a real local date.
 */
export function formatFrenchDate(date: LocalDate): string {
  const validity = validateLocalDate(date);
  if (!validity.ok) {
    throw new RangeError(`formatFrenchDate: invalid local date: ${JSON.stringify(date)}`);
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return `${day} ${FRENCH_MONTHS[month - 1]} ${year}`;
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Format a canonical `YYYY-MM` month key in French long form:
 * `formatFrenchMonth('2026-11')` → `'novembre 2026'` — the header of the
 * monthly summary's month switcher (issue #15). Like `formatFrenchDate`, the
 * key is parsed by hand (no `Date` object), so the month can never shift
 * through a timezone conversion (§4.3: these are local calendar months).
 *
 * @throws RangeError when `month` is not a real `YYYY-MM` month key.
 */
export function formatFrenchMonth(month: YearMonth): string {
  if (!MONTH_PATTERN.test(month)) {
    throw new RangeError(`formatFrenchMonth: invalid month: ${JSON.stringify(month)}`);
  }
  const year = Number(month.slice(0, 4));
  const monthOfYear = Number(month.slice(5, 7));
  return `${FRENCH_MONTHS[monthOfYear - 1]} ${year}`;
}
