import { formatFrenchDate } from '../src/domain/format';
import { groupMovementsByDay } from '../src/screens/homeLogic';

interface Row {
  readonly id: string;
  readonly date: string;
}

function row(id: string, date: string): Row {
  return { id, date };
}

describe('groupMovementsByDay', () => {
  it('returns an empty list for no rows', () => {
    expect(groupMovementsByDay([])).toEqual([]);
  });

  it('groups rows by local day, preserving input order of days and rows', () => {
    // listMovements output order: date DESC, created_at DESC, id DESC.
    const rows = [
      row('m5', '2026-11-29'),
      row('m4', '2026-11-28'),
      row('m3', '2026-11-28'),
      row('m2', '2026-11-28'),
      row('m1', '2026-11-27'),
    ];

    const groups = groupMovementsByDay(rows);

    expect(groups.map((group) => group.day)).toEqual(['2026-11-29', '2026-11-28', '2026-11-27']);
    expect(groups.map((group) => group.movements.map((movement) => movement.id))).toEqual([
      ['m5'],
      ['m4', 'm3', 'm2'],
      ['m1'],
    ]);
  });

  it('keeps same-day rows in their input order', () => {
    const rows = [row('m-later', '2026-11-28'), row('m-earlier', '2026-11-28')];

    const groups = groupMovementsByDay(rows);

    expect(groups).toHaveLength(1);
    expect(groups[0].day).toBe('2026-11-28');
    expect(groups[0].movements.map((movement) => movement.id)).toEqual(['m-later', 'm-earlier']);
  });

  it('merges non-consecutive rows of one day into its first-appearance group', () => {
    const rows = [row('m-a', '2026-11-28'), row('m-b', '2026-11-27'), row('m-c', '2026-11-28')];

    const groups = groupMovementsByDay(rows);

    expect(groups.map((group) => group.day)).toEqual(['2026-11-28', '2026-11-27']);
    expect(groups[0].movements.map((movement) => movement.id)).toEqual(['m-a', 'm-c']);
    expect(groups[1].movements.map((movement) => movement.id)).toEqual(['m-b']);
  });

  it('does not mutate the input array', () => {
    const rows = [row('m1', '2026-11-28'), row('m2', '2026-11-27')];
    const snapshot = rows.map((movement) => movement.id);

    groupMovementsByDay(rows);

    expect(rows.map((movement) => movement.id)).toEqual(snapshot);
  });

  it('produces day keys that formatFrenchDate renders as French day headers', () => {
    // Newest-first input, as listMovements returns it.
    const rows = [row('m1', '2026-12-01'), row('m2', '2026-11-29')];

    const groups = groupMovementsByDay(rows);
    const headers = groups.map((group) => formatFrenchDate(group.day));

    expect(groups.map((group) => group.day)).toEqual(['2026-12-01', '2026-11-29']);
    expect(headers).toEqual(['1 décembre 2026', '29 novembre 2026']);
  });
});
