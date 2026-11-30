import type { LocalDate } from '../domain/validation';

/**
 * Pure day-grouping for the home list (issue #13). No French strings, no
 * clock, no SQLite: the helper only buckets already-ordered rows by their
 * local calendar date and lets `formatFrenchDate` render headers on the
 * screen side.
 */

/** The only field grouping needs: a canonical local `YYYY-MM-DD` date. */
export interface DatedRow {
  readonly date: LocalDate;
}

/** One local calendar day together with the rows dated that day. */
export interface MovementDayGroup<Row> {
  readonly day: LocalDate;
  readonly movements: readonly Row[];
}

/**
 * Bucket `rows` by `row.date`, returning one group per distinct day.
 *
 * Groups appear in first-appearance order, and rows keep their input order
 * inside a group. Fed `listMovements` output (date DESC, created_at DESC,
 * id DESC) the result is exactly the display order: newest day first, same
 * day rows newest first — so grouping never re-sorts. Rows of one day that
 * arrive non-consecutively still merge into their first-appearance group.
 *
 * Pure: the input array and its rows are never mutated.
 */
export function groupMovementsByDay<Row extends DatedRow>(
  rows: readonly Row[],
): readonly MovementDayGroup<Row>[] {
  const groups: { day: LocalDate; movements: Row[] }[] = [];
  const indexByDay = new Map<LocalDate, number>();
  for (const row of rows) {
    const existing = indexByDay.get(row.date);
    if (existing === undefined) {
      indexByDay.set(row.date, groups.length);
      groups.push({ day: row.date, movements: [row] });
    } else {
      groups[existing].movements.push(row);
    }
  }
  return groups.map((group) => ({ day: group.day, movements: group.movements }));
}
