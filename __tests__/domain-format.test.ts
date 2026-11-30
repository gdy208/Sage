import { formatFcfa, formatFrenchDate } from '../src/domain/format';

describe('formatFcfa', () => {
  it('formats 10 000 F with a U+00A0 thousands separator', () => {
    expect(formatFcfa(10000)).toBe('10\u00A0000 F');
  });

  it('groups with a non-breaking space and keeps a plain space before F', () => {
    const formatted = formatFcfa(10000);
    expect(formatted.codePointAt(2)).toBe(0x00a0);
    expect(formatted.endsWith(' F')).toBe(true);
  });

  it('formats zero as 0 F', () => {
    expect(formatFcfa(0)).toBe('0 F');
  });

  it('formats negative balances', () => {
    expect(formatFcfa(-1500)).toBe('-1\u00A0500 F');
    expect(formatFcfa(-1)).toBe('-1 F');
  });

  it('formats amounts below 1000 without grouping', () => {
    expect(formatFcfa(1)).toBe('1 F');
    expect(formatFcfa(999)).toBe('999 F');
  });

  it('groups every three digits', () => {
    expect(formatFcfa(1234567890)).toBe('1\u00A0234\u00A0567\u00A0890 F');
  });

  it('formats Number.MAX_SAFE_INTEGER in full', () => {
    expect(formatFcfa(Number.MAX_SAFE_INTEGER)).toBe(
      '9\u00A0007\u00A0199\u00A0254\u00A0740\u00A0991 F',
    );
  });

  it('displays a fractional amount with a French decimal comma instead of rounding', () => {
    expect(formatFcfa(10.5)).toBe('10,5 F');
  });
});

describe('formatFrenchDate', () => {
  it("formats '2026-11-29' as '29 novembre 2026'", () => {
    expect(formatFrenchDate('2026-11-29')).toBe('29 novembre 2026');
  });

  it('renders the day as a plain number without a leading zero', () => {
    expect(formatFrenchDate('2026-01-01')).toBe('1 janvier 2026');
  });

  it('uses every long French month name', () => {
    const expected = [
      '15 janvier 2026',
      '15 février 2026',
      '15 mars 2026',
      '15 avril 2026',
      '15 mai 2026',
      '15 juin 2026',
      '15 juillet 2026',
      '15 août 2026',
      '15 septembre 2026',
      '15 octobre 2026',
      '15 novembre 2026',
      '15 décembre 2026',
    ];
    expected.forEach((value, index) => {
      const month = String(index + 1).padStart(2, '0');
      expect(formatFrenchDate(`2026-${month}-15`)).toBe(value);
    });
  });

  it('formats a leap day', () => {
    expect(formatFrenchDate('2024-02-29')).toBe('29 février 2024');
  });

  it('parses dates without constructing a Date object (no clock, no timezone)', () => {
    // A `new Date('2026-12-01')` parsed in a UTC-negative timezone is 30
    // November locally: guard the global so any Date-based parsing regresses
    // loudly instead of silently shifting the calendar day.
    const RealDate = globalThis.Date;
    class NoDateParsing {
      constructor(...args: unknown[]) {
        if (args.length > 0) {
          throw new Error('local dates must not be parsed through Date');
        }
      }
    }
    let formatted: string | undefined;
    globalThis.Date = NoDateParsing as unknown as DateConstructor;
    try {
      formatted = formatFrenchDate('2026-12-01');
    } finally {
      globalThis.Date = RealDate;
    }
    expect(formatted).toBe('1 décembre 2026');
  });

  it('throws RangeError for invalid dates', () => {
    expect(() => formatFrenchDate('2026-02-30')).toThrow(RangeError);
    expect(() => formatFrenchDate('26-11-29')).toThrow(RangeError);
    expect(() => formatFrenchDate('not a date')).toThrow(RangeError);
  });
});
